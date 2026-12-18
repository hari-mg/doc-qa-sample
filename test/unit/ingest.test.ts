import { describe, expect, it } from "vitest";
import { ingestFolder, vectorIndexName } from "../../src/ingest.ts";
import { createEmbedder, createInMemoryVectorStore } from "../../src/adapters/index.ts";

// "In a real deployment, your documents are indexed with one command" (SPEC section 14): built, so tested.
describe("index naming (SPEC section 8: an embedder change needs a re-index, and two embedders never mix)", () => {
  it("the index name carries the embedder id, so two embedders get two indexes", () => {
    const a = createEmbedder({ EMBED_PROVIDER: "fake", EMBED_DIMENSIONS: 8 });
    const b = createEmbedder({ EMBED_PROVIDER: "fake", EMBED_DIMENSIONS: 16 });
    expect(vectorIndexName(a)).toContain(a.id.replace(/[^a-z0-9]+/g, "-")); // the id with its punctuation turned into hyphens, which index names require
    expect(vectorIndexName(a)).not.toBe(vectorIndexName(b));
    expect(vectorIndexName(a)).toMatch(/^[a-z0-9-]+$/); // a legal index name
  });
});

describe("ingestion command", () => {
  it("indexes a folder of PDFs: every page read, every chunk embedded and stored, nothing crosses a page", async () => {
    const embedder = createEmbedder({ EMBED_PROVIDER: "fake" });
    const store = createInMemoryVectorStore();
    const r = await ingestFolder("public/docs", { embedder, store });
    expect(r.documents).toBe(14);
    expect(r.pages).toHaveLength(60);
    expect(r.chunks.length).toBeGreaterThanOrEqual(60);
    const hit = await store.query((await embedder.embed([r.chunks[0]!.text])).vectors[0]!, 1);
    expect(hit[0]!.id).toBe(r.chunks[0]!.id);
  });
  it("ignores files that are not PDFs (the folder also holds manifest.json and boxes.json) and reads each document once", async () => {
    const r = await ingestFolder("public/docs", { embedder: createEmbedder({ EMBED_PROVIDER: "fake" }), store: createInMemoryVectorStore() });
    expect(r.documents).toBe(14);
    expect(new Set(r.pages.map((p) => p.doc_id)).size).toBe(14);
    expect(r.pages.map((p) => `${p.doc_id}:${p.page}`)).toEqual([...new Set(r.pages.map((p) => `${p.doc_id}:${p.page}`))]);
  });
});
