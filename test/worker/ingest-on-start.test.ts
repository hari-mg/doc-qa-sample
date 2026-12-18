import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The model-choice run (SPEC 7.4) needs the real index filled once: the same ingestion the Worker does for local development,
// switched on by INGEST_ON_START=1 when a Vectorize binding is present. Without the flag a bound index is left alone (a deployed demo is indexed once, deliberately).
type Vec = { id: string; values: number[]; metadata?: Record<string, string | number> };
function fakeVectorize() {
  const upserts: Vec[][] = [];
  return { upserts, upsert: async (v: Vec[]) => { upserts.push(v); return {}; }, query: async () => ({ matches: [] }) };
}
const baseEnv = () => ({ ...(env as unknown as Record<string, unknown>), CHAT_PROVIDER: "fake", EMBED_PROVIDER: "fake", RERANK_PROVIDER: "passthrough", POOL_METER: "declared" });
async function freshWorker() { vi.resetModules(); return (await import("../../src/index.ts")).default; }
const chunkCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM chunks").first<{ n: number }>())!.n;

describe("indexing at start with a Vectorize binding", () => {
  beforeEach(() => { vi.restoreAllMocks(); });
  it("INGEST_ON_START=1 fills the bound index and the page tables with every chunk", async () => {
    const vec = fakeVectorize();
    const worker = await freshWorker();
    const res = await worker.fetch(new Request("https://x.test/api/status"), { ...baseEnv(), VECTORIZE: vec, INGEST_ON_START: "1" } as never);
    expect(res.status).toBe(200);
    const sent = vec.upserts.flat();
    expect(sent.length).toBeGreaterThan(50);
    expect(sent.length).toBe(await chunkCount());
    expect(new Set(sent.map((v) => v.id)).size).toBe(sent.length); // ids are the chunk ids, so a second run overwrites rather than duplicates
  });
  it("without the flag a bound index is left alone: nothing is upserted and no chunk is written", async () => {
    const vec = fakeVectorize();
    const before = await chunkCount(); // storage may carry rows from the test above; the point is that this start adds none
    const worker = await freshWorker();
    const res = await worker.fetch(new Request("https://x.test/api/status"), { ...baseEnv(), VECTORIZE: vec } as never);
    expect(res.status).toBe(200);
    expect(vec.upserts.length).toBe(0);
    expect(await chunkCount()).toBe(before);
  });
});
