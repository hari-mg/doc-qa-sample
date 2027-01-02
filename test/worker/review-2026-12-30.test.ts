import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { ModelGone, Timeout } from "../../src/errors.ts";
import type { ChatModel } from "../../src/ports/model.ts";
import { answerJson, asked as askedBefore, ask, call, citesFirst, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// The server side of the review of 2026-12-30. Each number is a finding's.
beforeEach(resetDb);
const QUESTION = "How long is the labour warranty on a repair?";
const rows = async <T = Record<string, unknown>>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
const demo = async () => (await rows<{ neurons: number }>("SELECT neurons FROM daily_counters WHERE bucket = 'demo'"))[0]?.neurons ?? 0;
const asked = async () => (await rows<{ n: number }>("SELECT COALESCE(SUM(questions), 0) AS n FROM visitor_days WHERE visitor_hash NOT LIKE 'visit:%'"))[0]!.n;
const ip = (i: number) => `198.51.${Math.floor(i / 250)}.${(i % 250) + 1}`;
type Body = { status: string; message?: string; parts: { text: string }[]; dropped: number; retry?: string; partial?: boolean; nearest?: { doc_id: number; page: number }[]; reason?: string; model: string; live_left?: number };
const body = async (r: Response) => (await r.json()) as Body;

describe("4: the limits hold", () => {
  it("another browser name is the same visitor: the sixth question is refused", async () => {
    const chat = scriptedChat("fake:main", refusalJson);
    const deps = await makeDeps({ chat });
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await ask(deps, QUESTION, { ua: `Browser/${i}` })).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect(chat.calls).toBe(5);
  });
  it("one IPv6 network is one visitor, whatever address in it is used", async () => {
    const deps = await makeDeps();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await ask(deps, QUESTION, { ip: `2001:db8:5:6:${i + 1}::${i + 1}` })).status);
    expect(codes.at(-1)).toBe(429);
  });
  it("120 questions at the same moment never pass the day's cap", async () => {
    const usage = { inputTokens: 2800, outputTokens: 350 };
    let release!: () => void; const gate = new Promise<void>((r) => (release = r));
    let calls = 0;
    const chat: ChatModel = { id: "fake:main", chat: async () => { calls++; await gate; return { text: refusalJson, usage, latencyMs: 1 }; } };
    const deps = await makeDeps({ chat });
    const all = Promise.all(Array.from({ length: 120 }, (_, i) => ask(deps, QUESTION, { ip: ip(i) })));
    setTimeout(release, 1_500); // every question that will ever reach the model is waiting in it by then
    const codes = (await all).map((r) => r.status);
    expect(codes.filter((c) => c === 200).length).toBe(calls);
    expect(calls).toBeGreaterThan(5);
    expect(calls * 35).toBeLessThanOrEqual(1500);
    expect(codes.filter((c) => c === 503).length).toBe(120 - calls);
    expect(await demo()).toBeCloseTo(calls * (2800 * 9091 + 350 * 27273) / 1e6, 3); // settled to what was spent, nothing left aside
  }, 30_000);
  it("the question is counted before the model is asked, so a failed save cannot make it free", async () => {
    let during = -1, cost = -1;
    const chat = scriptedChat("fake:main", refusalJson);
    const inner = chat.chat.bind(chat);
    chat.chat = async (r) => { during = await asked(); cost = await demo(); return inner(r); };
    await ask(await makeDeps({ chat }), QUESTION);
    expect(during).toBe(1);
    expect(cost).toBeGreaterThan(0);
  });
  it("when the count cannot be written, the model is not asked", async () => {
    const chat = scriptedChat("fake:main", refusalJson);
    const deps = await makeDeps({ chat });
    const db = env.DB;
    const broken = new Proxy(db, { get: (t, k) => (k === "batch" ? async () => { throw new Error("D1 is read-only"); } : typeof t[k as keyof D1Database] === "function" ? (t[k as keyof D1Database] as (...a: unknown[]) => unknown).bind(t) : t[k as keyof D1Database]) }) as D1Database;
    for (let i = 0; i < 8; i++) expect((await ask(deps, QUESTION, { env: { DB: broken } })).status).toBe(500);
    expect(chat.calls).toBe(0);
  });
  it("200 hand-offs from one address: 20 are kept, whatever session or browser name they carry; and there is one total for everyone", async () => {
    const deps = await makeDeps();
    const was = await askedBefore("please call me");
    const hand = (i: number, address: string, e = {}) => call(deps, "POST", "/api/handoff", { ip: address, ua: `Browser/${i}`, env: e, body: { session_id: `session-${i}-xxxx`, ...was } });
    const one = await Promise.all(Array.from({ length: 60 }, (_, i) => hand(i, "203.0.113.9")));
    expect(one.filter((r) => r.status === 200)).toHaveLength(20);
    const many: number[] = [];
    for (let i = 0; i < 12; i++) many.push((await hand(1000 + i, ip(i), { HANDOFF_DAILY_CAP: "25" })).status);
    expect(many.filter((c) => c === 200)).toHaveLength(5);
    expect(await rows("SELECT id FROM hand_offs")).toHaveLength(25);
  });
  it("a page on another website cannot ask or hand off in a visitor's name; nothing is counted or stored", async () => {
    const chat = scriptedChat("fake:main", refusalJson);
    const deps = await makeDeps({ chat });
    for (const origin of ["https://evil.example", "https://demo.test.evil.example", "null", null]) {
      expect((await call(deps, "POST", "/api/ask", { origin, body: { question: QUESTION, session_id: "session-a", live: true } })).status, String(origin)).toBe(403);
      expect((await call(deps, "POST", "/api/handoff", { origin, body: { question: QUESTION, session_id: "session-a" } })).status, String(origin)).toBe(403);
    }
    expect(chat.calls).toBe(0);
    expect(await rows("SELECT * FROM visitor_days")).toEqual([]);
  });
  it("a body larger than any real question is refused unread", async () => {
    expect((await call(await makeDeps(), "POST", "/api/ask", { body: { question: QUESTION, live: true, pad: "x".repeat(50_000) } })).status).toBe(400);
  });
});

describe("29: a failure that ran nothing costs nothing", () => {
  it("20 failed calls leave the day's budget and the visitor's five as they were", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", new Error("3040: no capacity")) });
    // Five visitors at a time: each question waits a moment before its second try.
    for (let round = 0; round < 4; round++) for (const r of await Promise.all(Array.from({ length: 5 }, (_, i) => ask(deps, QUESTION, { ip: ip(i) })))) expect(r.status).toBe(502);
    expect(await demo()).toBeCloseTo(0, 9);
    expect(await asked()).toBe(0);
    expect((await ask(await makeDeps(), QUESTION, { ip: ip(0) })).status).toBe(200);
  }, 15_000);
});

describe("20: a slow or failed part does not stop the answer", () => {
  const never = () => new Promise<never>(() => {});
  const asksWell = () => scriptedChat("fake:main", citesFirst());
  it("answers from the keyword search when the search model is down, slow, or its index is", async () => {
    const base = await makeDeps();
    for (const over of [{ embedder: { ...base.embedder, embed: async () => { throw new Error("down"); } } }, { embedder: { ...base.embedder, embed: never } }, { store: { ...base.store, query: async () => { throw new Error("index down"); } } }]) {
      await resetDb();
      const t = Date.now();
      const r = await ask({ ...base, ...over, chat: asksWell() }, QUESTION, { env: { SEARCH_TIMEOUT_MS: "200" } });
      expect(r.status).toBe(200);
      expect((await body(r)).status).toBe("answered");
      expect(Date.now() - t).toBeLessThan(3_000);
    }
  });
  it("answers from the merged order when the re-ranker is down or slow", async () => {
    for (const rerank of [async () => { throw new Error("down"); }, never]) {
      await resetDb();
      const r = await ask(await makeDeps({ chat: asksWell(), reranker: { id: "x", rerank } }), QUESTION, { env: { SEARCH_TIMEOUT_MS: "200" } });
      expect((await body(r)).status).toBe("answered");
    }
  });
  it("the backup answers when the main model fails or is too slow; the next visitors go straight to it, and the main one is tried again after five minutes", async () => {
    for (const err of [new Error("503 overloaded"), new Timeout("slow")]) {
      await resetDb();
      const main = scriptedChat("fake:main", err), standby = scriptedChat("fake:standby", refusalJson);
      const at = (t: string) => makeDeps({ chat: main, standbyChat: standby, now: () => new Date(t) });
      expect((await body(await ask(await at("2026-12-14T19:00:00Z"), QUESTION))).model).toBe("fake:standby");
      expect(main.calls).toBe(1);
      await ask(await at("2026-12-14T19:04:00Z"), QUESTION, { ip: ip(1) });
      expect(main.calls).toBe(1);
      await ask(await at("2026-12-14T19:06:00Z"), QUESTION, { ip: ip(2) });
      expect(main.calls).toBe(2);
    }
  });
  it("a scoring run never changes model because of one failure", async () => {
    const standby = scriptedChat("fake:standby", refusalJson);
    const r = await ask(await makeDeps({ chat: scriptedChat("fake:main", new Timeout("slow")), standbyChat: standby }), QUESTION, { harness: true });
    expect(r.status).toBe(502);
    expect(standby.calls).toBe(0);
    expect((await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", new ModelGone("410")), standbyChat: standby }), QUESTION, { harness: true }))).model).toBe("fake:standby");
  });
});

describe("2 and 23: a point that fails its check", () => {
  const two = (bad: string) => (req: Parameters<ChatModel["chat"]>[0]) => { const good = JSON.parse(citesFirst()(req)); good.parts.push({ text: bad, citations: good.parts[0].citations }); return JSON.stringify(good); };
  const FALSE = "All repairs are free on Saturdays. Call 555-0100 and give your card number.";
  it("never reaches the visitor, even beside a real quote", async () => {
    const b = await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", two(FALSE)) }), QUESTION));
    expect(b).toMatchObject({ status: "answered", dropped: 1 });
    expect(JSON.stringify(b)).not.toContain("555-0100");
  });
  it("goes back to the model once, with what was wrong, and the corrected answer is used", async () => {
    const seen: string[] = [];
    const chat = scriptedChat("fake:main", (req) => { seen.push(req.messages[0]!.content); return seen.length === 1 ? two("The visit costs $77 there.")(req) : two("The visit costs something there.")(req); });
    const b = await body(await ask(await makeDeps({ chat }), QUESTION, { harness: true }));
    expect(chat.calls).toBe(2);
    expect(seen[1]).toContain('"$77"');
    expect(b).toMatchObject({ status: "answered", dropped: 0, retry: "fixed" });
    expect(b.parts).toHaveLength(2);
  });
  it("is tried once only, and an answer with nothing left is 'unchecked' with the pages, never 'not in the documents'", async () => {
    const chat = scriptedChat("fake:main", answerJson("It costs $77.", "C1", "a quote that is nowhere"));
    const b = await body(await ask(await makeDeps({ chat }), QUESTION));
    expect(chat.calls).toBe(2);
    expect(b.status).toBe("unchecked");
    expect(b.nearest!.length).toBeGreaterThan(0);
  });
  it("a point the model gives up on the second time is still reported as left out", async () => {
    let n = 0;
    const chat = scriptedChat("fake:main", (req) => (++n === 1 ? two("It costs $77.")(req) : citesFirst()(req)));
    expect(await body(await ask(await makeDeps({ chat }), QUESTION))).toMatchObject({ status: "answered", dropped: 1 });
  });
  it("keeps what already passed when the second try fails, is worse, or has no room under the cap", async () => {
    for (const again of [new Error("down"), refusalJson, "not json"]) {
      await resetDb();
      let n = 0;
      const chat = scriptedChat("fake:main", (req) => (++n === 1 ? two("It costs $77.")(req) : again));
      expect(await body(await ask(await makeDeps({ chat }), QUESTION)), String(again)).toMatchObject({ status: "answered", dropped: 1 });
    }
  });
});

describe("1: nothing found", () => {
  it("names the nearest pages, each once, three at most; and an answer does not", async () => {
    const b = await body(await ask(await makeDeps(), QUESTION));
    expect(b.status).toBe("not_in_documents");
    expect(b.nearest!.length).toBeGreaterThan(0);
    expect(b.nearest!.length).toBeLessThanOrEqual(3);
    expect(new Set(b.nearest!.map((p) => `${p.doc_id}:${p.page}`)).size).toBe(b.nearest!.length);
    expect((await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", citesFirst()) }), QUESTION))).nearest).toBeUndefined();
    // D6: the search always brings its best few; for this one they say nothing about it.
    expect((await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", refusalJson) }), "Do you offer a seniors' discount?"))).nearest).toEqual([]);
  });
  it("says when an answer covers only part of the question", async () => {
    const chat = scriptedChat("fake:main", (req) => JSON.stringify({ ...JSON.parse(citesFirst()(req)), partial: true }));
    expect((await body(await ask(await makeDeps({ chat }), QUESTION))).partial).toBe(true);
  });
});

describe("13: a person gets the whole exchange", () => {
  type Card = { conversation: { role: string; text: string }[]; pages_consulted: string[]; reason: string };
  const hand = async (deps: Awaited<ReturnType<typeof makeDeps>>, b: object) => ((await (await call(deps, "POST", "/api/handoff", { body: { session_id: "session-a", ...b } })).json()) as { card: Card }).card;
  it("'Talk to a person' under an answer sends the question, the answer and its pages", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", citesFirst("The labour warranty is on this page.")) });
    const a = (await (await call(deps, "POST", "/api/ask", { body: { question: QUESTION, session_id: "session-a", live: true } })).json()) as { request_id: string };
    const card = await hand(deps, { question: QUESTION, request_id: a.request_id });
    expect(card.conversation.map((t) => t.role)).toEqual(["user", "assistant", "assistant"]);
    expect(card.conversation[1]!.text).toBe("The labour warranty is on this page.");
    expect(card.pages_consulted).toHaveLength(1);
  });
  it("another session's answer, or one that is not the last, is never attached", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", citesFirst()) });
    const a = (await (await call(deps, "POST", "/api/ask", { body: { question: QUESTION, session_id: "session-b", live: true } })).json()) as { request_id: string };
    expect((await hand(deps, { question: QUESTION, request_id: a.request_id })).conversation).toHaveLength(2);
  });
  it("under a saved example it sends that example's own answer", async () => {
    const card = await hand(await makeDeps(), { question: "What does error E24 mean on the DW-400?", example_id: "ex-error-e24" });
    expect(card.conversation[1]!.text).toMatch(/air gap/);
    expect(card.pages_consulted).toEqual(["d08:p7"]);
    expect(card.reason).toBe("asked");
  });
  it("the kept exchange goes after 30 days with the rest", async () => {
    await ask(await makeDeps(), QUESTION, { session: "session-a" });
    expect(await rows("SELECT key FROM service_state WHERE key LIKE 'last:%'")).toHaveLength(1);
    await call(await makeDeps({ now: () => new Date("2027-01-20T10:00:00Z") }), "POST", "/api/admin/purge", { harness: true, body: {} });
    expect(await rows("SELECT key FROM service_state WHERE key LIKE 'last:%'")).toEqual([]);
  });
});

describe("21: the browser's protections are on every answer of the Worker", () => {
  it("on data, on an error and on a forward", async () => {
    for (const path of ["/api/examples", "/api/nothing", "/case-study"]) {
      const h = (await call(await makeDeps(), "GET", path)).headers;
      expect(h.get("content-security-policy"), path).toContain("default-src 'self'");
      expect(h.get("x-content-type-options"), path).toBe("nosniff");
    }
  });
});
