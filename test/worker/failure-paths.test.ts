// What a visitor gets when something behind the demo fails (audit of 31 Dec: A2, A4 to A6, A8, E1, E2, E5). The real app with the real Claude connection; only api.anthropic.com is a stand-in.
import { env as workerEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatModel } from "../../src/adapters/index.ts";
import { ask, call, makeDeps, resetDb } from "./helpers.ts";

beforeEach(resetDb);
const SG = { country: "SG" }, Q = "How long is the labour warranty on a repair?", KEY = "test-key-never-shown";
type Step = (init: RequestInit) => Response | Promise<Response>;
/** A right answer from the first excerpt, as the API sends it: in pieces when it was asked for a stream. */
const okBody = (init: RequestInit, stop = "end_turn"): Response => {
  const sent = JSON.parse(String(init.body)), m = /\[(C\d+)\][^\n]*\n([^\n]*)/.exec(sent.messages[0].content as string);
  const text = JSON.stringify(m ? { status: "answered", reason: "", missing: "", parts: [{ citations: [{ chunk_id: m[1], quote: m[2]!.slice(0, 40) }], worked_out: [], text: "It is in the document." }], partial: false } : { status: "not_in_documents", reason: "", missing: "", parts: [], partial: false });
  const usage = { input_tokens: 5000, output_tokens: 600 };
  if (!sent.stream) return new Response(JSON.stringify({ content: [{ type: "thinking", thinking: "" }, { type: "text", text }], stop_reason: stop, stop_details: null, usage }));
  const events = [{ type: "message_start", message: { usage: { input_tokens: 5000, output_tokens: 1 } } }, { type: "ping" }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, ...text.match(/[^]{1,9}/g)!.map((t) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } })), { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 600 } }, { type: "message_stop" }];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
const err = (status: number, type: string, message: string, more: { details?: object; headers?: Record<string, string> } = {}): Step => () => new Response(JSON.stringify({ type: "error", error: { type, message, ...(more.details ? { details: more.details } : {}) }, request_id: "req_1" }), { status, headers: more.headers });
const refusal: Step = () => new Response(JSON.stringify({ content: [], stop_reason: "refusal", stop_details: { type: "refusal", category: "reasoning_extraction" }, usage: { input_tokens: 5000, output_tokens: 3 } }));
const hang: Step = (init) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
const overloaded = err(529, "overloaded_error", "Overloaded"), wrongKey = err(401, "authentication_error", `invalid x-api-key ${KEY}`);
const spent = err(400, "invalid_request_error", "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.");
/** A sentence of the visitor's, to look for where it must not be. */
const MINUTE = 60_000;

async function world(step: Step | Step[], over: Partial<Parameters<typeof makeDeps>[0]> = {}, settings: Record<string, string> = {}) {
  let steps = [step].flat(), clock = Date.parse("2026-12-14T19:00:00Z");
  const seen: { at: number; body: { model: string; stream?: boolean; messages: { content: string }[] }; aborted: () => boolean }[] = [], t0 = Date.now();
  const fetcher = (async (_url: string, init: RequestInit) => { const n = seen.length; seen.push({ at: Date.now() - t0, body: JSON.parse(String(init.body)), aborted: () => init.signal?.aborted === true }); return steps[Math.min(n, steps.length - 1)]!(init); }) as typeof fetch;
  const chat = createChatModel({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "claude-sonnet-5-6", CHAT_API_KEY: KEY, CHAT_REASONING_EFFORT: "low", CHAT_TIMEOUT_MS: "400", fetcher });
  const deps = await makeDeps({ chat, now: () => new Date(clock), ...over });
  const e = { LIVE_DAILY_QUESTIONS: "40", CHAT_TIMEOUT_MS: "400", SEARCH_TIMEOUT_MS: "300", ...settings };
  let visitor = 0;
  const go = async (o: { ip?: string; session?: string; check?: boolean; q?: string } = {}) => {
    const t = Date.now();
    const res = o.check ? await call(deps, "POST", "/api/ask", { cf: SG, env: e, harness: true, body: { question: o.q ?? Q, daily_check: true } }) : await ask(deps, o.q ?? Q, { cf: SG, env: e, ip: o.ip ?? `203.0.113.${++visitor}`, session: o.session ?? `session-${visitor}` });
    return { http: res.status, ms: Date.now() - t, ...((await res.json()) as { status?: string; message?: string; paused?: boolean; reason?: string; busy?: boolean; refused?: boolean; live_left?: number }) };
  };
  const status = async (harness = false, from: { ip?: string; session?: string } = {}) => (await (await call(deps, "GET", "/api/status", { cf: SG, env: e, harness, ip: from.ip, session: from.session })).json()) as { state: string; reason?: string; live_left: number; last_failure?: Record<string, unknown> };
  return { go, status, seen, answerWith: (...s: Step[]) => { steps = s; seen.length = 0; }, wait: (ms: number) => { clock += ms; } };
}
const everyone = async () => (await workerEnv.DB.prepare("SELECT questions FROM visitor_days WHERE visitor_hash = 'all:demo'").first<{ questions: number }>())?.questions ?? 0;

describe("the app and the real connection together", () => {
  it("sends what is configured and answers", async () => {
    const w = await world(okBody);
    expect(await w.go()).toMatchObject({ http: 200, status: "answered" });
    expect(w.seen[0]!.body).toMatchObject({ model: "claude-sonnet-5-6" });
    expect(w.seen).toHaveLength(1);
  });
  it("the model's name comes from the setting", async () => {
    let body: { model?: string } = {};
    const chat = createChatModel({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "another-model", CHAT_API_KEY: KEY, fetcher: (async (_u: string, i: RequestInit) => { body = JSON.parse(String(i.body)); return okBody(i); }) as typeof fetch });
    await ask(await makeDeps({ chat }), Q, { cf: SG, env: { LIVE_DAILY_QUESTIONS: "40" } });
    expect(body.model).toBe("another-model");
  });
});

describe("waiting before a second try (A6)", () => {
  it("waits a moment after 'overloaded'", async () => { const w = await world([overloaded, okBody], {}, { CHAT_TIMEOUT_MS: "2000" }); expect(await w.go()).toMatchObject({ status: "answered" }); expect(w.seen).toHaveLength(2); expect(w.seen[1]!.at - w.seen[0]!.at).toBeGreaterThanOrEqual(480); });
  it("waits as long as it is told", async () => { const w = await world([err(429, "rate_limit_error", "rate limit", { headers: { "retry-after": "1" } }), okBody], {}, { CHAT_TIMEOUT_MS: "2000" }); expect(await w.go()).toMatchObject({ status: "answered" }); expect(w.seen[1]!.at - w.seen[0]!.at).toBeGreaterThanOrEqual(980); });
  it("told to wait longer than the question has: no second try, and the visitor hears at once that it is busy", async () => { const w = await world(err(429, "rate_limit_error", "rate limit", { headers: { "retry-after": "30" } })); expect(await w.go()).toMatchObject({ http: 503, busy: true }); expect(w.seen).toHaveLength(1); });
  it("a broken line or a server error is tried once more too", async () => { for (const bad of [err(500, "api_error", "Internal server error"), (() => { throw new TypeError("fetch failed"); }) as Step, (() => new Response("<html>gateway</html>")) as Step]) { const w = await world([bad, okBody], {}, { CHAT_TIMEOUT_MS: "2000" }); expect(await w.go()).toMatchObject({ status: "answered" }); } });
});

describe("one time limit for a whole question (E1)", () => {
  const never = () => new Promise<never>(() => {}), dead = { embedder: { id: "workers-ai:@cf/baai/bge-m3", dimensions: 256, embed: never }, reranker: { id: "workers-ai:@cf/baai/bge-reranker-base", rerank: never } };
  it("the search and every call share it", async () => { const w = await world(hang, dead); const r = await w.go(); expect(r.http).toBe(502); expect(r.ms).toBeLessThan(1000); expect(r.ms).toBeGreaterThan(500); });
  it("a search that hangs costs its own limit once, not once for each part", async () => { const w = await world(okBody, dead); const r = await w.go(); expect(r.status).toBe("answered"); expect(r.ms).toBeLessThan(480); });
  it("a call that nobody waits for any more is stopped", async () => { const w = await world(hang); await w.go(); expect(w.seen.map((s) => s.aborted())).toEqual(w.seen.map(() => true)); });
});

describe("a question that got no answer takes nothing from the others (A2)", () => {
  it("one after another", async () => { const w = await world(hang, {}, { LIVE_DAILY_QUESTIONS: "2", CHAT_TIMEOUT_MS: "60" }); for (let i = 0; i < 3; i++) expect((await w.go()).http).toBe(502); w.wait(2 * 60 * MINUTE); w.answerWith(okBody); expect(await w.go()).toMatchObject({ status: "answered" }); });
  it("many at once: the next visitor is told it is busy, not that the day is used up, and the day is free again after", async () => {
    const w = await world(hang, {}, { LIVE_DAILY_QUESTIONS: "4", CHAT_TIMEOUT_MS: "300" });
    const slow = Array.from({ length: 4 }, () => w.go());
    await new Promise((r) => setTimeout(r, 200));
    expect(await w.go()).toMatchObject({ http: 503, busy: true });
    expect((await w.status()).state).toBe("ok");
    await Promise.all(slow);
    expect(await everyone()).toBe(0);
  });
  it("yet the money stays bounded: after 20 of them in a day each one counts", async () => {
    const w = await world(() => new Response(JSON.stringify({ content: [{ type: "text", text: "I cannot say." }], stop_reason: "end_turn", usage: { input_tokens: 5000, output_tokens: 600 } }))); // paid for, and no use
    for (let i = 0; i < 25; i++) await w.go();
    expect(await everyone()).toBe(5);
  });
});

describe("the money is used up, and the limit is raised (A4)", () => {
  it("visitors come back within minutes, without the daily check", async () => {
    const w = await world(spent);
    expect(await w.go()).toMatchObject({ http: 503, paused: true, reason: "money" });
    const calls = w.seen.length;
    expect(await w.go()).toMatchObject({ reason: "money" });
    expect(w.seen).toHaveLength(calls); // nobody is asked again at once
    expect((await w.status()).state).toBe("paused");
    w.answerWith(okBody); w.wait(16 * MINUTE);
    expect((await w.status()).state).toBe("ok"); // the page opens its box again for the first one who comes
    expect(await w.go()).toMatchObject({ status: "answered" });
  });
  it("while it is still used up the box stays shut, and one try is made in each quarter of an hour", async () => {
    const w = await world(spent); await w.go(); w.answerWith(spent); w.wait(16 * MINUTE);
    const all = await Promise.all(Array.from({ length: 5 }, () => w.status()));
    expect(all.map((s) => s.state)).toEqual(Array(5).fill("paused"));
    expect(w.seen).toHaveLength(1);
  });
  it("the account's cap (429) and an empty account count as money too", async () => {
    for (const s of [err(429, "rate_limit_error", "This organisation's limit", { details: { error_code: "enforced_spend_limit_reached" } }), err(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.")]) { const w = await world(s); expect(await w.go()).toMatchObject({ paused: true, reason: "money" }); expect(w.seen).toHaveLength(1); await resetDb(); }
  });
  it("the same limit in other words still shuts the box, and opens it again (E2)", async () => {
    const w = await world(err(400, "invalid_request_error", "Limite d'utilisation atteinte pour cet espace de travail."));
    expect((await w.go()).http).toBe(503);
    expect((await w.status()).state).toBe("paused");
    w.answerWith(okBody); w.wait(16 * MINUTE);
    expect((await w.status()).state).toBe("ok");
  });
});

describe("a broken connection shows (A5, E5)", () => {
  const logged: string[] = [];
  beforeEach(() => { logged.length = 0; for (const m of ["error", "warn", "log"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logged.push(a.map((x) => (x instanceof Error ? `${x.name} ${x.message} ${x.stack} ${JSON.stringify(x)}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }); });
  afterEach(() => { vi.restoreAllMocks(); });
  it.each([["a wrong key", wrongKey, "key", 401], ["a withdrawn model", err(404, "not_found_error", "model: claude-sonnet-5-6"), "model", 404]])("%s: the status says so, the next visitor is not made to wait, and a record is left", async (_n, step, kind, http) => {
    const w = await world(step);
    expect(await w.go()).toMatchObject({ http: 503, paused: true, reason: "trouble" });
    const calls = w.seen.length;
    expect(await w.go()).toMatchObject({ http: 503, reason: "trouble" });
    expect(w.seen).toHaveLength(calls);
    expect(await w.status()).toMatchObject({ state: "paused", reason: "trouble" });
    expect((await w.status()).last_failure).toBeUndefined(); // for the owner only
    expect((await w.status(true)).last_failure).toMatchObject({ kind, http, request_id: "req_1" });
    w.answerWith(okBody); w.wait(16 * MINUTE);
    expect((await w.status()).state).toBe("ok"); // the owner put it right
    expect(await everyone()).toBe(0);
  });
  it("one question that the service will not take does not shut the box for everyone", async () => {
    const w = await world((i) => (/zebra/.test(String(i.body)) ? err(400, "invalid_request_error", "messages: this text is not accepted")(i) : okBody(i)));
    expect((await w.go({ q: "Is a zebra a door seal?" })).http).toBe(502);
    expect((await w.status()).state).toBe("ok");
    expect(await w.go()).toMatchObject({ status: "answered" });
  });
  it("three failures in a row rest the box, and an answer in between starts the count again", async () => {
    const w = await world(overloaded, {}, { CHAT_TIMEOUT_MS: "250" });
    await w.go(); await w.go(); w.answerWith(okBody); await w.go(); w.answerWith(overloaded); await w.go(); await w.go();
    expect((await w.status()).state).toBe("ok");
    await w.go();
    expect(await w.status()).toMatchObject({ state: "paused", reason: "trouble" });
    w.answerWith(okBody); w.wait(6 * MINUTE);
    expect((await w.status()).state).toBe("ok");
  });
  it("a refusal keeps its kind, and shuts nothing", async () => { const w = await world(refusal); expect(await w.go()).toMatchObject({ http: 502, refused: true }); expect(await w.status(true)).toMatchObject({ state: "ok", last_failure: { kind: "refusal", said: "reasoning_extraction" } }); });
  it("no key and no question in a log or a record", async () => {
    for (const s of [wrongKey, overloaded, refusal, err(400, "invalid_request_error", `you sent: ${Q}`), hang]) { await resetDb(); const w = await world(s, {}, { CHAT_TIMEOUT_MS: "200" }); await w.go(); logged.push(JSON.stringify(await w.status(true))); }
    expect(logged.length).toBeGreaterThan(5);
    expect(logged.join("\n")).not.toContain(KEY);
    expect(logged.join("\n")).not.toContain("labour warranty");
  });
});

describe("one browser is one visitor (E8)", () => {
  // Seen live on 31 December: the same laptop had 5 questions left over IPv4 and 4 over IPv6, and a browser changes between the two by itself.
  it("counts the same over two addresses, and has five questions, not ten", async () => {
    const w = await world(okBody), v4 = "203.0.113.50", v6 = "2001:db8:1:2::5", session = "one-browser-1";
    expect(await w.go({ ip: v6, session })).toMatchObject({ live_left: 4 });
    for (const ip of [v4, v6]) expect((await w.status(false, { ip, session })).live_left).toBe(4);
    for (const ip of [v4, v6, v4, v6]) expect((await w.go({ ip, session })).http).toBe(200);
    expect((await w.go({ ip: v4, session })).http).toBe(429);
    expect((await w.go({ ip: v6, session })).http).toBe(429);
  });
  it("a new visit from the same address brings no new questions", async () => {
    const w = await world(okBody), ip = "203.0.113.51";
    for (let i = 0; i < 5; i++) await w.go({ ip, session: `new-visit-${i}` });
    expect((await w.go({ ip, session: "new-visit-9" })).http).toBe(429);
    expect((await w.status(false, { ip, session: "new-visit-9" })).live_left).toBe(0);
  });
  it("a question without an answer goes back to both counts", async () => {
    const w = await world(overloaded, {}, { CHAT_TIMEOUT_MS: "250" }), session = "one-browser-2";
    await w.go({ ip: "203.0.113.52", session });
    expect((await w.status(false, { ip: "203.0.113.53", session })).live_left).toBe(5);
  });
});

describe("the search fails and Claude does not", () => {
  const down = async () => { throw new Error("Workers AI is down"); };
  it.each([["the search models", { embedder: { id: "workers-ai:@cf/baai/bge-m3", dimensions: 256, embed: down }, reranker: { id: "workers-ai:@cf/baai/bge-reranker-base", rerank: down } }], ["the index", { store: { query: down, upsert: async () => {}, remove: async () => {} } }]])("%s: the question is answered from a search by words", async (_n, over) => { const w = await world(okBody, over as never); expect(await w.go()).toMatchObject({ status: "answered", by_words: true }); });
});
