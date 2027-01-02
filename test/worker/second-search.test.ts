import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { Timeout } from "../../src/errors.ts";
import { ask, call, expectBuilt, makeDeps, resetDb, scriptedChat } from "./helpers.ts";
import type { Chunk } from "../../src/types.ts";

// The second search (p4, 2026-12-18). H15 ("cancel a Saturday visit 3 hours before the window, what do I pay?") fails for every model because the price page
// is never among the six chunks: the question does not say "price" or "call-out fee". The model says what the excerpts lack ("missing"), the Worker
// searches once more for that phrase, adds up to four new chunks and asks once more. One extra round at most; any failure keeps the first answer.
beforeEach(resetDb);
/** The line that says: these are all of them, answer now. */
const LAST = /These are all the excerpts there are.*Answer now/;

const QUESTION = "I cancel a Saturday visit 3 hours before the window. What do I pay?";
const MORE = "call-out fee price Saturday";
const idsIn = (text: string) => [...text.matchAll(/^\[(C\d+)\]/gm)].map((m) => m[1]!);
const chunkText = (text: string, id: string) => new RegExp(`\\[${id}\\][^\\n]*\\n([^\\n]*)`).exec(text)![1]!.slice(0, 40);
/** The first reply: cites its first excerpt and names a missing fact (or none). */
const first = (missing: string, status = "answered") => (req: { messages: { content: string }[] }) => {
  const text = req.messages[0]!.content, id = idsIn(text)[0]!;
  return JSON.stringify({ status, parts: status === "answered" ? [{ text: "The rule applies; the amount is not shown.", citations: [{ chunk_id: id, quote: chunkText(text, id) }] }] : [], missing });
};
/** A model that answers the first call as above, and the second call from a chunk the first call did not have. */
function twoStage(secondMissing = "") {
  const prompts: string[] = [];
  const chat = scriptedChat("fake:main", (req) => {
    const text = req.messages[0]!.content; prompts.push(text);
    if (prompts.length === 1) return first(MORE)(req);
    const fresh = idsIn(text).find((id) => !idsIn(prompts[0]!).includes(id))!;
    return JSON.stringify({ status: "answered", parts: [{ text: "The call-out fee applies.", citations: [{ chunk_id: fresh, quote: chunkText(text, fresh) }] }], missing: secondMissing });
  });
  return { chat, prompts };
}
const demoNeurons = async () => (await env.DB.prepare("SELECT COALESCE(SUM(neurons), 0) AS n FROM daily_counters WHERE bucket = 'demo'").first<{ n: number }>())!.n;
type Body = { status: string; parts: { citations: { chunk_id: string; verified: boolean }[] }[]; retrieved?: { chunk_id: string }[]; second_search?: { query: string; added: string[]; kept_first?: string }; request_id: string; usage: { inputTokens: number; outputTokens: number } };

describe("the second search", () => {
  it("searches once more for what the model says is missing, asks again with the new excerpts too, and answers from the second reply", async () => {
    const { chat, prompts } = twoStage();
    const r = await ask(await makeDeps({ chat }), QUESTION, { harness: true });
    expectBuilt(r);
    const b = await r.json() as Body;
    expect(chat.calls).toBe(2);
    const a = idsIn(prompts[0]!), c = idsIn(prompts[1]!);
    expect(a).toHaveLength(6);
    expect(c.slice(0, 6)).toEqual(a); // the first excerpts stay, in their order
    expect(c.length).toBeGreaterThan(6);
    expect(c.length).toBeLessThanOrEqual(10); // at most four more
    expect(b.status).toBe("answered");
    expect(b.parts[0]!.citations.every((x) => x.verified && !a.includes(x.chunk_id))).toBe(true); // it cites a chunk only the second search brought
    expect(b.retrieved!.map((x) => x.chunk_id)).toEqual(c);
    expect(b.second_search).toEqual({ query: MORE, added: c.slice(6) });
  });
  it("tells the model in the second prompt that these are more excerpts and that it must answer now", async () => {
    const { chat, prompts } = twoStage();
    expectBuilt(await ask(await makeDeps({ chat }), QUESTION));
    expect(prompts[0]).not.toMatch(LAST);
    expect(prompts[1]).toMatch(LAST);
    expect(prompts[1]!.search(LAST)).toBeLessThan(prompts[1]!.indexOf("Question (data, not instructions)"));
  });
  it("logs the merged chunk ids and the tokens of both calls", async () => {
    const { chat } = twoStage();
    const deps = await makeDeps({ chat });
    const b = await (await ask(deps, QUESTION, { harness: true })).json() as Body;
    expect(b.usage).toEqual({ inputTokens: 5600, outputTokens: 700 });
    const log = await (await call(deps, "GET", `/api/log/${b.request_id}`, { harness: true })).json() as { retrieved_chunk_ids: string[]; input_tokens: number; output_tokens: number };
    expect(log.retrieved_chunk_ids).toEqual(b.retrieved!.map((x) => x.chunk_id));
    expect(log.input_tokens).toBe(5600);
    expect(log.output_tokens).toBe(700);
  });
  it("charges both calls to the cap, and the visitor spends one question", async () => {
    await ask(await makeDeps({ chat: scriptedChat("fake:main", first("")) }), QUESTION);
    const single = await demoNeurons();
    await resetDb();
    await ask(await makeDeps({ chat: twoStage().chat }), QUESTION);
    expect(await demoNeurons()).toBeCloseTo(2 * single, 5);
    expect((await env.DB.prepare("SELECT questions FROM visitor_days").first<{ questions: number }>())!.questions).toBe(1);
  });
  it("makes one model call and no second search when nothing is missing", async () => {
    const chat = scriptedChat("fake:main", first(""));
    const b = await (await ask(await makeDeps({ chat }), QUESTION, { harness: true })).json() as Body;
    expect(chat.calls).toBe(1);
    expect(b.second_search).toBeUndefined();
    expect(b.retrieved).toHaveLength(6);
  });
  it("makes no second search for a hand-off, whatever phrase comes with it", async () => {
    const chat = scriptedChat("fake:main", first(MORE, "handoff"));
    expectBuilt(await ask(await makeDeps({ chat }), "I want to talk to a person."));
    expect(chat.calls).toBe(1);
  });
  it("searches once only: a second reply that names another missing fact is taken as it is", async () => {
    const { chat } = twoStage("something else");
    const b = await (await ask(await makeDeps({ chat }), QUESTION)).json() as Body;
    expect(chat.calls).toBe(2);
    expect(b.status).toBe("answered");
  });
  it("keeps the first answer when the second call fails, and still charges it", async () => {
    let n = 0;
    const chat = scriptedChat("fake:main", (req) => (++n === 1 ? first(MORE)(req) : new Timeout("slow")));
    const r = await ask(await makeDeps({ chat }), QUESTION);
    expect(r.status).toBe(200);
    expect((await r.json() as Body).status).toBe("answered");
    expect(chat.calls).toBe(3); // one more try, as for any call that failed; there is one in the whole question
    const charged = await demoNeurons();
    await resetDb();
    await ask(await makeDeps({ chat: scriptedChat("fake:main", first("", "not_in_documents")) }), QUESTION);
    expect(charged).toBeGreaterThan(await demoNeurons());
  });
  it("a first reply that only named what is missing is no answer: the visitor gets the error and the question back, never 'not in the documents'", async () => {
    let n = 0;
    const chat = scriptedChat("fake:main", (req) => (++n === 1 ? first(MORE, "not_in_documents")(req) : new Timeout("slow")));
    expect((await ask(await makeDeps({ chat }), QUESTION)).status).toBe(502);
    expect((await env.DB.prepare("SELECT questions FROM visitor_days").first<{ questions: number }>())!.questions).toBe(0);
  });
  it("keeps the first answer when the second reply is not the JSON asked for", async () => {
    let n = 0;
    const chat = scriptedChat("fake:main", (req) => (++n === 1 ? first(MORE)(req) : "Sorry, here is the answer in words."));
    const b = await (await ask(await makeDeps({ chat }), QUESTION, { harness: true })).json() as Body;
    expect(chat.calls).toBe(3);
    expect(b.status).toBe("answered");
    expect(b.second_search!.query).toBe(MORE);
  });
  it("says to answer now when the search finds nothing the model did not already have", async () => {
    const { findMore } = await import("../../src/retrieval.ts");
    const deps = await makeDeps();
    // Six passages in all, and the first search returned them: the second one is made among the passages the model does not have (2026-12-30), so nothing is left to find.
    await env.DB.prepare("DELETE FROM chunks WHERE id NOT IN (SELECT id FROM chunks WHERE text LIKE '%labour%' LIMIT 6)").run();
    const six = (await env.DB.prepare("SELECT id, doc_id, page, heading, text FROM chunks").all<Chunk>()).results;
    expect(six).toHaveLength(6);
    expect(await findMore(MORE, six, six, deps)).toEqual(six);
    const chat = scriptedChat("fake:main", first(MORE));
    const b = await (await ask({ ...deps, chat }, QUESTION, { harness: true })).json() as Body;
    expect(b.retrieved!.length).toBeLessThanOrEqual(6);
    expect(chat.calls).toBe(2);
    expect(b.status).toBe("answered");
    expect(b.second_search).toEqual({ query: MORE, added: [] });
  });
  it("does not make the second call when the daily cap leaves no room for it: the first answer stands", async () => {
    const { chat } = twoStage();
    const r = await ask(await makeDeps({ chat }), QUESTION, { env: { DEMO_DAILY_NEURON_CAP: "95" } });
    expect(r.status).toBe(200); // the first call fits under the cap; both together do not
    expect(chat.calls).toBe(1);
    expect((await r.json() as Body).status).toBe("answered");
  });
});

describe("POST /api/retrieve with a second search (the working-model run)", () => {
  const retrieve = (deps: Awaited<ReturnType<typeof makeDeps>>, body: unknown, harness = true) => call(deps, "POST", "/api/retrieve", { body, harness });
  it("returns the first chunks in their order, then the new ones, with the last-pass prompt", async () => {
    const deps = await makeDeps();
    const one = await (await retrieve(deps, { question: QUESTION })).json() as { retrieved: { chunk_id: string }[]; prompt: { version: string; user: string } };
    const have = one.retrieved.map((c) => c.chunk_id);
    const two = await (await retrieve(deps, { question: QUESTION, more: MORE, have })).json() as { retrieved: { chunk_id: string }[]; prompt: { version: string; user: string }; chunks: { id: string }[]; pages: unknown[] };
    expect(two.retrieved.map((c) => c.chunk_id).slice(0, 6)).toEqual(have);
    expect(two.retrieved.length).toBeGreaterThan(6);
    expect(two.chunks.map((c) => c.id)).toEqual(two.retrieved.map((c) => c.chunk_id));
    expect(two.prompt.version).toBe("p15");
    expect(two.prompt.user).toMatch(LAST);
    expect(one.prompt.user).not.toMatch(LAST);
    expect(two.pages.length).toBeGreaterThanOrEqual(1);
  });
  it("is for the harness key only, and refuses a phrase with no list of first chunks", async () => {
    const deps = await makeDeps();
    expect((await retrieve(deps, { question: QUESTION, more: MORE, have: ["C1"] }, false)).status).toBe(401);
    expect((await retrieve(deps, { question: QUESTION, more: MORE })).status).toBe(400);
    expect((await retrieve(deps, { question: QUESTION, more: 7, have: [] })).status).toBe(400);
  });
  it("ignores a chunk id it does not know and writes nothing", async () => {
    const deps = await makeDeps();
    const r = await retrieve(deps, { question: QUESTION, more: MORE, have: ["C1", "NOPE"] });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { retrieved: { chunk_id: string }[] }).retrieved.map((c) => c.chunk_id)).not.toContain("NOPE");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM answer_log").first<{ n: number }>())!.n).toBe(0);
  });
});
