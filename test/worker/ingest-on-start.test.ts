import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";

// What a start does to the documents. A deployed copy (Vectorize bound) is left alone; a local one makes its in-memory vectors again from the text that is loaded,
// so a changed document stays changed (review finding 6: a second start kept the old price list).
const baseEnv = () => ({ ...(env as unknown as Record<string, unknown>), CHAT_PROVIDER: "fake", EMBED_PROVIDER: "fake", RERANK_PROVIDER: "passthrough", POOL_METER: "declared", HARNESS_KEY: "k", VISITOR_SECRET: "s", LOAD_DOCUMENTS: "on" });
async function freshWorker() { vi.resetModules(); return (await import("../../src/index.ts")).default; }
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;
const get = (path: string, init?: RequestInit) => new Request(`https://x.test${path}`, { ...init, headers: { authorization: "Bearer k", "content-type": "application/json" } });

describe("the documents at a start", () => {
  beforeEach(async () => { vi.restoreAllMocks(); await env.DB.batch([env.DB.prepare("DELETE FROM pages"), env.DB.prepare("DELETE FROM chunks")]); });
  it("a local copy with nothing loaded takes the bundled documents", async () => {
    expect((await (await freshWorker()).fetch(get("/api/status"), baseEnv() as never)).status).toBe(200);
    expect(await count("SELECT COUNT(DISTINCT doc_id) AS n FROM pages")).toBe(14);
  });
  it("a replaced document stays replaced after the next start, and is found by its new words", async () => {
    await (await freshWorker()).fetch(get("/api/admin/documents/10", { method: "PUT", body: JSON.stringify({ pages: ["The zeppelin surcharge is 77 dollars."] }) }), baseEnv() as never);
    const again = await freshWorker();
    const r = (await (await again.fetch(get("/api/retrieve", { method: "POST", body: JSON.stringify({ question: "zeppelin surcharge" }) }), baseEnv() as never)).json()) as { retrieved: { doc_id: number }[] };
    expect(r.retrieved[0]!.doc_id).toBe(10);
    expect(await count("SELECT COUNT(*) AS n FROM pages WHERE doc_id = 10")).toBe(1);
  });
  it("a bound index is left alone: nothing is upserted and no chunk is written", async () => {
    const sent: unknown[] = [];
    const VECTORIZE = { upsert: async (v: unknown) => { sent.push(v); return {}; }, deleteByIds: async () => ({}), query: async () => ({ matches: [] }) };
    expect((await (await freshWorker()).fetch(get("/api/status"), { ...baseEnv(), VECTORIZE } as never)).status).toBe(200);
    expect(sent).toEqual([]);
    expect(await count("SELECT COUNT(*) AS n FROM chunks")).toBe(0);
  });
});

it("the daily timer deletes what is older than 30 days (review of 2026-12-30, finding 14)", async () => {
  await env.DB.prepare("INSERT INTO hand_offs (id, session_id, time_utc, reason, conversation, pages_consulted) VALUES ('old-card', 's', '2020-01-01T00:00:00.000Z', 'asked', '[]', '[]')").run();
  await (await freshWorker()).scheduled({} as never, baseEnv() as never);
  expect(await count("SELECT COUNT(*) AS n FROM hand_offs WHERE id = 'old-card'")).toBe(0);
});
