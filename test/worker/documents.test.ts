import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createEmbedder, createInMemoryVectorStore } from "../../src/adapters/index.ts";
import { textHash } from "../../src/documents.ts";
import { ask, call, citesFirst, makeDeps, resetDb, scriptedChat } from "./helpers.ts";

// Choice 8, agreed 2026-12-30 (review finding 6): the Worker's side of `npm run ingest`: add, replace, remove, and nothing old left behind.
beforeEach(resetDb);
const embedder = createEmbedder({ EMBED_PROVIDER: "fake" });
const ON = { LOAD_DOCUMENTS: "on" };
const n = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;
async function setup() {
  await env.DB.batch([env.DB.prepare("DELETE FROM pages"), env.DB.prepare("DELETE FROM chunks")]);
  const store = createInMemoryVectorStore();
  const deps = { ...(await makeDeps({ chat: scriptedChat("fake:main", citesFirst()), store })) };
  await env.DB.batch([env.DB.prepare("DELETE FROM pages"), env.DB.prepare("DELETE FROM chunks")]); // a copy with nothing loaded yet
  const put = (id: number, pages: unknown, harness = true, e: object = ON) => call(deps, "PUT", `/api/admin/documents/${id}`, { harness, env: e, body: { pages } });
  const list = async () => ((await (await call(deps, "GET", "/api/admin/documents", { harness: true, env: ON })).json()) as { documents: unknown[] }).documents;
  const nearest = async (text: string) => (await store.query((await embedder.embed([text])).vectors[0]!, 50)).map((m) => m.id);
  return { deps, store, put, list, nearest };
}

describe("loading documents", () => {
  it("adds, lists, replaces and removes; the old text and its vectors are gone each time", async () => {
    const { deps, put, list, nearest } = await setup();
    expect(await (await put(1, ["The tariff for a boiler visit is 40 dollars.", "Second page, about parking."])).json()).toEqual({ pages: 2, chunks: 2, replaced: false });
    await put(2, ["Holiday rules for the office."]);
    expect(await list()).toEqual([{ doc_id: 1, pages: 2, hash: await textHash(["The tariff for a boiler visit is 40 dollars.", "Second page, about parking."]) }, { doc_id: 2, pages: 1, hash: await textHash(["Holiday rules for the office."]) }]);
    expect(await (await put(1, ["The tariff for a boiler visit is 55 dollars."])).json()).toEqual({ pages: 1, chunks: 1, replaced: true });
    expect(await n("SELECT COUNT(*) AS n FROM chunks WHERE text LIKE '%40 dollars%' OR text LIKE '%parking%'")).toBe(0);
    expect((await nearest("tariff boiler visit")).length).toBe(2); // one vector for each document: no leftovers
    const r = (await (await ask(deps, "What is the tariff for a boiler visit?")).json()) as { parts: { citations: { quote: string }[] }[] };
    expect(r.parts[0]!.citations[0]!.quote).toContain("The tariff");
    expect(await (await call(deps, "DELETE", "/api/admin/documents/1", { harness: true, env: ON })).json()).toEqual({ removed: true });
    expect(await nearest("tariff boiler visit")).toHaveLength(1);
    expect(await n("SELECT COUNT(*) AS n FROM pages WHERE doc_id = 1")).toBe(0);
  });
  it("a load that stops half way leaves the old text and its vectors in place, and the next run puts it right", async () => {
    const { deps, store, put, list, nearest } = await setup();
    await put(1, ["Old wording of the rule."]);
    const before = await list(), vectors = await nearest("wording rule");
    const upsert = store.upsert; store.upsert = async () => { throw new Error("the index is away"); };
    expect((await put(1, ["New wording of the rule."])).status).toBe(500);
    store.upsert = upsert;
    const DB = new Proxy(env.DB, { get: (t, k) => { if (k === "batch") return async () => { throw new Error("the database is away"); }; const v = Reflect.get(t, k); return typeof v === "function" ? v.bind(t) : v; } }) as D1Database;
    expect((await call(deps, "PUT", "/api/admin/documents/1", { harness: true, env: { ...ON, DB }, body: { pages: ["New wording of the rule."] } })).status).toBe(500);
    expect([await list(), await nearest("wording rule")]).toEqual([before, vectors]);
    expect((await put(1, ["New wording of the rule."])).status).toBe(200);
    expect(await nearest("wording rule")).toHaveLength(1);
  });
  it("old vectors that could not be cleared are never an answer: the text is what counts", async () => {
    const { deps, store, put, list } = await setup();
    await put(1, ["The tariff for a boiler visit is 40 dollars."]);
    store.remove = async () => { throw new Error("the index is away"); };
    expect((await put(1, ["The tariff for a boiler visit is 55 dollars."])).status).toBe(200);
    expect(await list()).toMatchObject([{ hash: await textHash(["The tariff for a boiler visit is 55 dollars."]) }]);
    expect(await (await ask(deps, "What is the tariff for a boiler visit?")).text()).not.toContain("40 dollars");
  });
  it("needs the key, and the switch: the live demo's documents cannot be changed even with the key", async () => {
    const { put, deps } = await setup();
    expect((await put(1, ["x y z"], false)).status).toBe(401);
    expect((await put(1, ["x y z"], true, {})).status).toBe(404);
    expect((await call(deps, "DELETE", "/api/admin/documents/1", { harness: true })).status).toBe(404);
    expect(await n("SELECT COUNT(*) AS n FROM pages")).toBe(0);
  });
  it("refuses a document with no text, and one too large for the database", async () => {
    const { put } = await setup();
    for (const pages of [undefined, [], ["", " "], [1]]) expect((await put(1, pages)).status).toBe(400);
    expect((await put(1, ["word ".repeat(400_000)])).status).toBe(413);
    expect((await put(1, ["\u0b95\u0b9f ".repeat(300_000)])).status).toBe(413); // Tamil: three bytes a letter, and the database counts bytes
  });
  it("saved examples written for other documents are not offered; asking for a person still is", async () => {
    const { deps, put } = await setup();
    await put(1, ["Holiday rules for the office."]);
    const { groups } = (await (await call(deps, "GET", "/api/examples")).json()) as { groups: { label: string }[] };
    expect(groups.map((g) => g.label)).toEqual(["Talk to a person"]);
  });
});
