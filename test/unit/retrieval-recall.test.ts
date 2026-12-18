import { beforeAll, describe, expect, it } from "vitest";
import { createEmbedder, createInMemoryVectorStore, createReranker } from "../../src/adapters/index.ts";
import { ingestFolder } from "../../src/ingest.ts";
import { findChunks } from "../../src/retrieval.ts";
import { loadCases } from "../../harness/dataset.ts";
import { pageRef } from "../../harness/types.ts";
import type { Chunk } from "../../src/types.ts";

// SPEC 7.2 (retrieval hit rate): does the find step put an answer-bearing page among the 6 chunks the model sees?
// Measured here with the test embedder and the pass-through re-ranker, so it is a floor: the live models are expected to do better, and the real number comes from the harness.
let chunks: Chunk[];
const deps = { embedder: createEmbedder({ EMBED_PROVIDER: "fake" }), store: createInMemoryVectorStore(), reranker: createReranker({ RERANK_PROVIDER: "passthrough" }) };
beforeAll(async () => { chunks = (await ingestFolder("public/docs", deps)).chunks; });

describe("find step on the dev questions", () => {
  it("returns exactly 6 chunks, from the indexed set, for any question", async () => {
    const got = await findChunks("How long is a quote valid?", chunks, deps);
    expect(got).toHaveLength(6);
    expect(got.every((c) => chunks.some((x) => x.id === c.id))).toBe(true);
  });
  it("puts a gold page among the 6 chunks for at least 80% of the answerable dev questions (floor with the test embedder)", async () => {
    const answerable = loadCases("dev").filter((c) => c.expected_status === "answered");
    let hits = 0;
    const misses: string[] = [];
    for (const c of answerable) {
      const got = await findChunks(c.question, chunks, deps);
      const pages = new Set(got.map((g) => pageRef(g.doc_id, g.page)));
      if (c.gold_pages.some((p) => pages.has(p))) hits++; else misses.push(c.id);
    }
    expect(hits / answerable.length, `missed: ${misses.join(", ")}`).toBeGreaterThanOrEqual(0.8);
  });
});
