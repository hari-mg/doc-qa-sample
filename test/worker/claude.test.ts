import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { BadOutput, Busy, NoSecondTry, QuotaExceeded } from "../../src/errors.ts";
import { ask, call, type CallOpts, citesFirst, makeDeps, type Reply, resetDb, scriptedChat } from "./helpers.ts";

// The demo answers with Claude Sonnet, a paid model (agreed 2026-12-30): 40 typed questions a day for everyone, a money limit at Claude, and only in the countries Claude serves.
beforeEach(resetDb);
const QUESTION = "How long is the labour warranty on a repair?";
const CLAUDE = "anthropic:claude-sonnet-5-6", SG = { country: "SG" };
type Body = { status?: string; state?: string; message?: string; paused?: boolean; busy?: boolean; elsewhere?: boolean; reason?: string; back_at?: string | null; live_left?: number; neurons?: number; model?: string; safety?: { text: string } };
const claude = async (reply: Reply = citesFirst(), id = CLAUDE) => { const chat = scriptedChat(id, reply); return { chat, deps: await makeDeps({ chat }) }; };
const from = (n: number) => `203.0.113.${n}`;
const go = async (deps: Awaited<ReturnType<typeof makeDeps>>, o: CallOpts & { q?: string; live?: string; check?: boolean } = {}) => {
  const opts = { cf: SG, ...o, env: { LIVE_DAILY_QUESTIONS: o.live ?? "40", ...o.env } };
  const res = o.check ? await call(deps, "POST", "/api/ask", { ...opts, harness: true, body: { question: o.q ?? QUESTION, daily_check: true } }) : await ask(deps, o.q ?? QUESTION, opts);
  return { status: res.status, body: (await res.json()) as Body };
};
const status = async (deps: Awaited<ReturnType<typeof makeDeps>>, o: CallOpts & { live?: string } = {}) => (await (await call(deps, "GET", "/api/status", { cf: SG, ...o, env: { LIVE_DAILY_QUESTIONS: o.live ?? "40", ...o.env } })).json()) as Body;

describe("a daily number of questions for everyone together", () => {
  it("past it nobody is asked at Claude, and the page hears when questions are back", async () => {
    const { chat, deps } = await claude();
    for (const n of [1, 2]) expect((await go(deps, { ip: from(n), live: "2" })).status).toBe(200);
    expect((await go(deps, { ip: from(3), live: "2" }))).toMatchObject({ status: 503, body: { paused: true, reason: "all_used", back_at: "2026-12-15T00:00:00.000Z" } });
    expect(chat.calls).toBe(2);
    expect(await status(deps, { live: "2" })).toMatchObject({ state: "paused", back_at: "2026-12-15T00:00:00.000Z" });
    expect((await status(deps, { live: "3" })).state).toBe("ok");
  });
  it("questions that arrive in the same moment cannot pass it together", async () => {
    const { chat, deps } = await claude();
    const all = await Promise.all(Array.from({ length: 20 }, (_, n) => go(deps, { ip: from(n + 1), live: "5" })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(5);
    expect(chat.calls).toBe(5);
    expect((await status(deps, { live: "6", ip: from(1) })).state).toBe("ok"); // the refused ones left nothing behind
  });
  it("a visitor over their own five takes nothing from everyone's", async () => {
    const { deps } = await claude();
    for (let i = 0; i < 6; i++) await go(deps, { live: "6" });
    expect((await go(deps, { ip: from(2), live: "6" })).status).toBe(200);
  });
  it("a question that got no answer goes back to the visitor and to everyone, whether Claude was paid for it or not", async () => {
    const free = await claude(new Busy("slow down"));
    expect((await go(free.deps, { live: "1" })).status).toBe(503);
    expect(await status(free.deps, { live: "1" })).toMatchObject({ state: "ok", live_left: 5 });
    const paid = await claude(new BadOutput("cut off", { inputTokens: 5_000, outputTokens: 4_700 }));
    expect((await go(paid.deps, { live: "1" })).status).toBe(502);
    expect(await status(paid.deps, { live: "1" })).toMatchObject({ state: "ok", live_left: 5 }); // how often in a day: failure-paths.test.ts
  });
  it("paid failures are given back to one visitor three times a day, no more", async () => {
    const { deps } = await claude(new BadOutput("cut off", { inputTokens: 5_000, outputTokens: 4_700 }));
    for (let i = 0; i < 5; i++) await go(deps);
    expect((await status(deps)).live_left).toBe(3);
  });
  it("the daily check has its own, and answers when the visitors' are used up", async () => {
    const { chat, deps } = await claude();
    await go(deps, { live: "1" });
    for (let i = 0; i < 12; i++) expect((await go(deps, { check: true, live: "1" })).status).toBe(200);
    expect(await go(deps, { check: true, live: "1" })).toMatchObject({ status: 503, body: { reason: "all_used" } });
    expect(chat.calls).toBe(13);
  });
  it("test runs with the key are counted apart from the visitors, up to the same number", async () => {
    const { deps } = await claude();
    expect((await go(deps, { harness: true, live: "1" })).status).toBe(200);
    expect(await go(deps, { harness: true, live: "1" })).toMatchObject({ status: 503, body: { reason: "all_used" } });
    expect((await go(deps, { live: "1" })).status).toBe(200);
  });
});

describe("Neurons: a paid model outside Cloudflare uses none, the search still has its cap", () => {
  it("Claude answers under a cap far too small for Cloudflare's own model, and the log holds the search alone", async () => {
    const { deps } = await claude(), small = { DEMO_DAILY_NEURON_CAP: "20" };
    const { status: code, body } = await go(deps, { env: small });
    expect(code).toBe(200);
    expect(body.neurons).toBe(0); // the search of these tests is free
    expect((await status(deps, { env: small })).state).toBe("ok");
    expect(await go(deps, { ip: from(2), env: { DEMO_DAILY_NEURON_CAP: "5" } })).toMatchObject({ status: 503, body: { reason: "demo_cap" } });
    expect((await status(deps, { env: { DEMO_DAILY_NEURON_CAP: "5" } })).state).toBe("paused");
  });
  it("a model on Cloudflare keeps both limits, and a paid one without a daily number keeps the Neuron cap", async () => {
    for (const [id, live] of [["workers-ai:@cf/google/gemma-4-26b-a4b-it", "40"], [CLAUDE, ""]] as const) {
      const { deps } = await claude(citesFirst(), id);
      expect(await go(deps, { live, env: { DEMO_DAILY_NEURON_CAP: "20" } }), id).toMatchObject({ status: 503, body: { reason: "demo_cap" } });
    }
  });
});

describe("Claude has no money left", () => {
  const gone = (backAt?: string) => new QuotaExceeded("limit reached", { paid: true, backAt });
  it("asked once, the question given back, everybody rests until the day Claude names, and no more calls are made", async () => {
    let empty = true;
    const { chat, deps } = await claude((req) => (empty ? gone("2027-01-01T00:00:00.000Z") : citesFirst()(req)));
    expect(await go(deps)).toMatchObject({ status: 503, body: { paused: true, reason: "money", back_at: "2027-01-01T00:00:00.000Z" } });
    expect(await go(deps, { ip: from(2) })).toMatchObject({ status: 503, body: { paused: true, reason: "money", back_at: "2027-01-01T00:00:00.000Z" } });
    expect(chat.calls).toBe(1);
    expect(await status(deps)).toMatchObject({ state: "paused", back_at: "2027-01-01T00:00:00.000Z", live_left: 5 });
    const later = { ...deps, now: () => new Date("2026-12-20T10:00:00Z") };
    expect((await status(later)).state).toBe("paused");
    empty = false;
    expect((await status({ ...deps, now: () => new Date("2027-01-01T00:00:01Z") })).state).toBe("ok");
  });
  it("no day named: no day is promised, and it is tried again within the hour", async () => {
    let empty = true;
    const { deps } = await claude((req) => (empty ? gone() : citesFirst()(req)));
    expect((await go(deps)).body).toMatchObject({ paused: true, reason: "money", back_at: null });
    expect(await status(deps)).toMatchObject({ state: "paused", back_at: null });
    empty = false;
    expect((await status({ ...deps, now: () => new Date("2026-12-14T19:16:00Z") })).state).toBe("ok");
  });
  it("the daily check still tries, and its first answer opens the box again", async () => {
    let empty = true;
    const { deps } = await claude((req) => (empty ? gone("2027-01-01T00:00:00.000Z") : citesFirst()(req)));
    await go(deps);
    expect((await go(deps, { check: true })).status).toBe(503);
    empty = false;
    expect((await go(deps, { check: true })).status).toBe(200);
    expect((await status(deps)).state).toBe("ok");
    expect((await go(deps, { ip: from(2) })).status).toBe(200);
  });
  it("an answer already in hand is still shown when the money ends in the middle of it", async () => {
    let calls = 0;
    const { deps } = await claude((req) => (++calls > 1 ? gone() : JSON.stringify({ ...JSON.parse(citesFirst()(req)), missing: "labour warranty dates" })));
    expect((await go(deps)).body.status).toBe("answered");
    expect((await status(deps)).state).toBe("paused");
  });
});

describe("other failures at Claude", () => {
  it("busy: one more try, then the busy words with Try again, and nothing used", async () => {
    const { chat, deps } = await claude(new Busy("overloaded"));
    expect(await go(deps)).toMatchObject({ status: 503, body: { busy: true, message: "Many people are asking right now. Try again in a moment." } });
    expect(chat.calls).toBe(2);
  });
  it("nothing it is asked is taken: one call and one short test, then the box rests, the question given back", async () => {
    const { chat, deps } = await claude(new NoSecondTry("HTTP 401"));
    expect(await go(deps)).toMatchObject({ status: 503, body: { paused: true, reason: "trouble", message: "Live questions are not working just now. The examples still work." } });
    expect(chat.calls).toBe(2);
    expect((await status(deps)).live_left).toBe(5);
  });
  it("a refusal: one call, words that do not say to try the same again, and the question given back", async () => {
    const { chat, deps } = await claude(new NoSecondTry("refused", { refused: true, usage: { inputTokens: 5, outputTokens: 9 } }));
    const r = await go(deps);
    expect(r).toMatchObject({ status: 502, body: { refused: true } });
    expect(r.body.message).toBe("I can't answer that question. Ask another one, or try an example.");
    expect(chat.calls).toBe(1);
    expect((await status(deps)).live_left).toBe(5);
  });
  it("a copy with a backup model asks that one instead", async () => {
    for (const e of [new NoSecondTry("HTTP 401"), new Busy("overloaded")]) {
      const chat = scriptedChat(CLAUDE, e), standbyChat = scriptedChat("fake:standby", citesFirst());
      expect((await go(await makeDeps({ chat, standbyChat }), { ip: from(e instanceof Busy ? 8 : 9) })).body).toMatchObject({ status: "answered", model: "fake:standby" });
    }
  });
});

describe("countries Claude is not offered in", () => {
  const HK = { country: "HK" };
  it("the question goes nowhere, nothing is counted, and the reply says why", async () => {
    const { chat, deps } = await claude();
    for (const cf of [HK, { country: "CN" }, { country: "RU" }, { country: "T1" }, { country: "XX" }, { country: "UA", regionCode: "43" }, { country: "UA" }, {}]) {
      const r = await go(deps, { cf });
      expect(r, JSON.stringify(cf)).toMatchObject({ status: 403, body: { elsewhere: true } });
      expect((await status(deps, { cf })).state, JSON.stringify(cf)).toBe("elsewhere");
    }
    expect(chat.calls).toBe(0);
    for (const t of ["answer_log", "daily_counters", "visitor_days"]) expect((await env.DB.prepare(`SELECT * FROM ${t}`).all()).results, t).toEqual([]);
  });
  it("a request that carries no country at all is not served either", async () => { expect((await go((await claude()).deps, { cf: undefined })).status).toBe(403); });
  it("the countries on the list are served, their territories too", async () => {
    const { deps } = await claude();
    for (const [i, cf] of [SG, { country: "IN" }, { country: "US" }, { country: "PR" }, { country: "UA", regionCode: "30" }].entries()) expect((await go(deps, { cf, ip: from(i + 20) })).status, JSON.stringify(cf)).toBe(200);
  });
  it("danger, asking for the safety line, the examples and a hand-off work everywhere", async () => {
    const { deps } = await claude();
    expect((await go(deps, { cf: HK, q: "I smell gas" })).body).toMatchObject({ status: "handoff", reason: "danger" });
    expect(await go(deps, { cf: HK, q: "What does it cost to replace a burnt cable?" })).toMatchObject({ status: 403, body: { elsewhere: true, safety: { text: expect.any(String) } } });
    expect((await call(deps, "GET", "/api/examples", { cf: HK })).status).toBe(200);
    expect((await call(deps, "POST", "/api/handoff", { cf: HK, body: { session_id: "session-a", example_id: "ex-talk-person" } })).status).not.toBe(403);
  });
  it("the owner's own runs with the key, and a copy on another model, have no such rule", async () => {
    expect((await go((await claude()).deps, { cf: HK, check: true })).status).toBe(200);
    expect((await go((await claude(citesFirst(), "openai-compatible:local")).deps, { cf: HK })).status).toBe(200);
  });
});
