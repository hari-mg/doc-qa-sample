import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { asked, ask, call, expectBuilt, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// SPEC 3.3 and layer I: each visitor sees only their own hand-offs; the demo sends nothing.
beforeEach(resetDb);
const HANDOFF = JSON.stringify({ status: "handoff", parts: [] });

describe("Staff inbox (demo)", () => {
  it("a second session sees none of the first one's hand-offs, only the three labelled examples", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", HANDOFF) });
    expectBuilt(await ask(deps, "I want to talk to a person.", { session: "session-first" }));
    const mine = await (await call(deps, "GET", "/api/handoffs?session_id=session-first")).json() as { own: unknown[]; examples: { label: string }[] };
    expect(mine.own).toHaveLength(1);
    const other = await (await call(deps, "GET", "/api/handoffs?session_id=session-second")).json() as { own: unknown[]; examples: { label: string }[] };
    expect(other.own).toEqual([]);
    expect(other.examples.map((e) => e.label)).toEqual(["Example", "Example", "Example"]);
    expect(JSON.stringify(other)).not.toContain("talk to a person");
  });
  it("sends nothing anywhere in the demo: no outlet but the inbox is on", async () => {
    const hits: string[] = [];
    const deps = await makeDeps({ chat: scriptedChat("fake:main", HANDOFF) });
    const original = globalThis.fetch;
    globalThis.fetch = (async (...a: Parameters<typeof fetch>) => { hits.push(String(a[0])); return original(...a); }) as typeof fetch;
    try { expectBuilt(await ask(deps, "I want to talk to a person.", { session: "session-first" })); } finally { globalThis.fetch = original; }
    expect(hits).toEqual([]);
  });
  it("a card holds time, reason, the conversation and the pages consulted, and no personal field", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", HANDOFF) });
    expectBuilt(await ask(deps, "I want to talk to a person.", { session: "session-first" }));
    const { own } = await (await call(deps, "GET", "/api/handoffs?session_id=session-first")).json() as { own: Record<string, unknown>[] };
    expect(Object.keys(own[0]!).sort()).toEqual(["conversation", "id", "pages_consulted", "reason", "session_id", "time_utc"]);
  });
  const reasonFor = async (deps: Awaited<ReturnType<typeof makeDeps>>) => {
    const { own } = await (await call(deps, "GET", "/api/handoffs?session_id=session-first")).json() as { own: { reason: string }[] };
    return own.map((c) => c.reason);
  };
  it("a direct request for a person gives the reason 'asked'", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", HANDOFF) });
    expectBuilt(await ask(deps, "I want to talk to a person.", { session: "session-first" }));
    expect(await reasonFor(deps)).toEqual(["asked"]);
  });
  it("a hand-off for which the model names no reason gives the reason 'listed_topic'", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", HANDOFF) });
    expectBuilt(await ask(deps, "My technician damaged my floor.", { session: "session-first" }));
    expect(await reasonFor(deps)).toEqual(["listed_topic"]);
  });
  it("two misses in a row, then the visitor accepts the offer (POST /api/handoff), gives the reason 'repeated_not_found'; one miss is not enough", async () => {
    const deps = await makeDeps(); // the default fake model answers "not in the documents"
    expectBuilt(await ask(deps, "Do you offer a seniors' discount?", { session: "session-first" }));
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: "session-first" } })).status, "no offer after one miss").toBe(409);
    expectBuilt(await ask(deps, "Do you offer a student discount?", { session: "session-first" }));
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: "session-first" } })).status).toBe(200);
    expect(await reasonFor(deps)).toEqual(["repeated_not_found"]);
  });
  it("a hand-off that was not asked for in this session cannot be created for another session's misses", async () => {
    const deps = await makeDeps();
    expectBuilt(await ask(deps, "Do you offer a seniors' discount?", { session: "session-first" }));
    expectBuilt(await ask(deps, "Do you offer a student discount?", { session: "session-first" }));
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: "session-second" } })).status).toBe(409);
  });
});

describe("saved hand-off examples and the live count (batch 3)", () => {
  const SID = "visitor-session-0001";
  it("tapping a saved hand-off example makes the visitor's own card: no model call, no Neurons, reason from the example", async () => {
    const chat = scriptedChat("fake:main", refusalJson);
    const deps = await makeDeps({ chat });
    for (const [example_id, reason] of [["ex-talk-person", "asked"], ["ex-floor-damage", "complaint"]] as const) {
      const res = await call(deps, "POST", "/api/handoff", { body: { session_id: SID, example_id } });
      expect(res.status, example_id).toBe(200);
      expect(((await res.json()) as { card: { reason: string } }).card.reason).toBe(reason);
    }
    expect(chat.calls).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_counters").first<{ n: number }>())!.n).toBe(0);
    const inbox = (await (await call(deps, "GET", `/api/handoffs?session_id=${SID}`)).json()) as { own: { reason: string }[]; examples: unknown[] };
    expect(inbox.own.map((c) => c.reason).sort()).toEqual(["asked", "complaint"]);
    expect(inbox.examples).toHaveLength(3);
  });
  it("only a saved hand-off example can be tapped: an answered example or an invented id is refused and writes nothing", async () => {
    const deps = await makeDeps();
    for (const example_id of ["ex-warranty-length", "ex-seniors-discount", "made-up", 7, undefined]) {
      const res = await call(deps, "POST", "/api/handoff", { body: { session_id: SID, example_id } });
      expect(res.status, String(example_id)).toBe(409);
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM hand_offs").first<{ n: number }>())!.n).toBe(0);
  });
  it("a session cannot pile up saved cards without end (10 at most)", async () => {
    const deps = await makeDeps();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await call(deps, "POST", "/api/handoff", { body: { session_id: SID, ...(await asked(`Question ${i}`)) } })).status;
    expect(last).toBe(429);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM hand_offs WHERE session_id = ?").bind(SID).first<{ n: number }>())!.n).toBe(10);
  });
  it("a saved card needs a real session id, like every other hand-off", async () => {
    const deps = await makeDeps();
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: "none", example_id: "ex-talk-person" } })).status).toBe(409);
  });
  it("the status line tells this visitor how many live questions are left today, and writes nothing", async () => {
    const deps = await makeDeps();
    const left = async (ip: string) => ((await (await call(deps, "GET", "/api/status", { ip })).json()) as { live_left: number }).live_left;
    expect(await left("198.51.100.1")).toBe(5);
    await ask(deps, "Do you offer a seniors' discount?", { ip: "198.51.100.1" });
    expect(await left("198.51.100.1")).toBe(4);
    expect(await left("198.51.100.2")).toBe(5); // another visitor's count is separate
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM visitor_days").first<{ n: number }>())!.n;
    await left("198.51.100.3");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM visitor_days").first<{ n: number }>())!.n).toBe(before);
  });
  // Audit of batch 3: found 30 cards from 30 made-up session ids, 11 cards from 20 parallel requests, and a hand-off after a live miss that threw away the visitor's own words.
  it("a visitor cannot get round the cap with new session ids: 20 cards a day for one visitor, however many ids", async () => {
    const deps = await makeDeps();
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) statuses.push((await call(deps, "POST", "/api/handoff", { ip: "198.51.100.9", body: { session_id: `fresh-session-${String(i).padStart(3, "0")}`, example_id: "ex-talk-person" } })).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(20);
    expect(statuses.slice(20).every((s) => s === 429)).toBe(true);
    expect((await call(deps, "POST", "/api/handoff", { ip: "198.51.100.10", body: { session_id: "another-visitor-001", example_id: "ex-talk-person" } })).status).toBe(200); // another visitor is not affected
  });
  it("the session cap holds when requests arrive at the same moment", async () => {
    const deps = await makeDeps();
    const questions = await Promise.all(Array.from({ length: 20 }, (_, i) => asked(`Question ${i}`)));
    const all = await Promise.all(questions.map((q) => call(deps, "POST", "/api/handoff", { body: { session_id: SID, ...q } })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(10);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM hand_offs WHERE session_id = ?").bind(SID).first<{ n: number }>())!.n).toBe(10);
  });
  it("Talk to a person after a question the visitor typed keeps the visitor's own words in the card", async () => {
    const deps = await makeDeps();
    const res = await call(deps, "POST", "/api/handoff", { body: { session_id: SID, ...(await asked("Can I change my booking to Friday?")) } });
    expect(res.status).toBe(200);
    const card = ((await res.json()) as { card: { reason: string; conversation: { role: string; text: string }[] } }).card;
    expect(card.reason).toBe("asked");
    expect(card.conversation[0]).toEqual({ role: "user", text: "Can I change my booking to Friday?" });
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: SID, question: "x".repeat(301) } })).status).toBe(400);
    expect((await call(deps, "POST", "/api/handoff", { body: { session_id: "none", question: "Hello there" } })).status).toBe(409);
  });
});
