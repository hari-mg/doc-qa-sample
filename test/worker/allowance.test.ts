import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { QuotaExceeded } from "../../src/errors.ts";
import { ask, call, type CallOpts, citesFirst, makeDeps, resetDb, scriptedChat } from "./helpers.ts";

// 2026-12-31: Cloudflare went on refusing the account's AI calls after 00:00 UTC, with nothing used that day, and the demo rested although Claude could answer.
// Claude does not draw on Cloudflare's allowance, so without it the search goes on by words and the visitor still gets an answer.
beforeEach(resetDb);
const QUESTION = "How long is the labour warranty on a repair?", CLAUDE = "anthropic:claude-sonnet-5-6", FREE = "workers-ai:@cf/google/gemma-4-26b-a4b-it";
type Body = { status?: string; state?: string; reason?: string; by_words?: boolean };
const out = () => Promise.reject(new QuotaExceeded("4006: you have used up your daily free allocation of 10,000 neurons"));
const blocked = async (id = CLAUDE, which: "both" | "rerank" = "both") => {
  const base = await makeDeps(), chat = scriptedChat(id, citesFirst());
  return { chat, deps: { ...base, chat, ...(which === "both" ? { embedder: { ...base.embedder, embed: out } } : {}), reranker: { ...base.reranker, rerank: out } } };
};
type D = Awaited<ReturnType<typeof makeDeps>>;
const o: CallOpts = { cf: { country: "SG" }, env: { LIVE_DAILY_QUESTIONS: "40" } };
const go = async (deps: D, opts: CallOpts = o, q = QUESTION) => { const r = await ask(deps, q, opts); return { status: r.status, body: (await r.json()) as Body }; };
const state = async (deps: D, opts: CallOpts = o) => ((await (await call(deps, "GET", "/api/status", opts)).json()) as Body).state;

describe("Cloudflare's allowance is used up and Claude writes the answers", () => {
  it.each(["both", "rerank"] as const)("the question is answered from a search by words (%s refused), and the demo does not rest", async (which) => {
    const { chat, deps } = await blocked(CLAUDE, which);
    expect(await go(deps)).toMatchObject({ status: 200, body: { status: "answered" } });
    expect(await state(deps)).toBe("ok");
    expect((await go(deps)).status).toBe(200);
    expect(chat.calls).toBe(2);
    expect(await env.DB.prepare("SELECT value FROM service_state WHERE key = 'paused_day'").first()).toBeNull();
  });
  it("a question that shares no word with the documents still reaches Claude, whose own search phrase finds the page", async () => {
    const prompts: string[] = [], { deps } = await blocked();
    const chat = scriptedChat(CLAUDE, (req) => {
      prompts.push(req.messages.at(-1)!.content);
      return prompts.length === 1 ? JSON.stringify({ status: "not_in_documents", parts: [], reason: "", missing: "labour warranty on repairs" }) : citesFirst()(req);
    });
    expect(await go({ ...deps, chat }, o, "¿Cuánto dura la garantía?")).toMatchObject({ status: 200, body: { status: "answered" } });
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toMatch(/\[C\d+\]/);
  });
  it("a rest that an earlier version wrote down for today no longer counts", async () => {
    const { deps } = await blocked();
    await env.DB.prepare("INSERT INTO service_state (key, value, updated_utc) VALUES ('paused_day', '2026-12-14', '2026-12-14T18:00:00.000Z')").run();
    expect(await state(deps)).toBe("ok");
    expect((await go(deps)).status).toBe(200);
  });
  it("the daily check passes and is told that the search ran by words", async () => {
    const { deps } = await blocked();
    const check = async (d: D) => (await (await call(d, "POST", "/api/ask", { ...o, harness: true, body: { question: QUESTION, daily_check: true } })).json()) as Body;
    expect(await check(deps)).toMatchObject({ status: "answered", by_words: true });
    expect((await check(await makeDeps({ chat: scriptedChat(CLAUDE, citesFirst()) }))).by_words).toBeUndefined();
  });
  // Second list of 31 Dec: with this flag never written, every test still passed.
  it("the status says that the search runs by words, and stops saying it once the search is whole again", async () => {
    const { deps } = await blocked(), whole = await makeDeps({ chat: scriptedChat(CLAUDE, citesFirst()) });
    const search = async (d: D) => ((await (await call(d, "GET", "/api/status", o)).json()) as { search: string }).search;
    expect(await search(whole)).toBe("full");
    await go(deps);
    expect(await search(deps)).toBe("words");
    await go(whole);
    expect(await search(whole)).toBe("full");
  });
  it("a scoring run still stops, so a weaker search is never scored as the real one", async () => {
    const { chat, deps } = await blocked();
    const run = await call(deps, "POST", "/api/ask", { ...o, harness: true, body: { question: QUESTION } });
    expect(run.status).toBe(503);
    expect((await call(deps, "POST", "/api/retrieve", { ...o, harness: true, body: { question: QUESTION } })).status).not.toBe(200);
    expect(chat.calls).toBe(0);
    expect(await state(deps)).toBe("ok"); // and it does not put the visitors' demo to rest
    expect(await env.DB.prepare("SELECT value FROM service_state WHERE key = 'paused_day'").first(), "nor writes down that it should").toBeNull();
  });
});

it("with a model of Cloudflare's own the demo rests as before: its answers draw on the same allowance", async () => {
  const { chat, deps } = await blocked(FREE);
  expect(await go(deps, { env: { DEMO_DAILY_NEURON_CAP: "1500" } })).toMatchObject({ status: 503, body: { reason: "account_quota" } });
  expect(chat.calls).toBe(0);
  expect(await state(deps, {})).toBe("paused");
});
