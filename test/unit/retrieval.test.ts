import { describe, expect, it } from "vitest";
import { findChunks, findMore, keywordRank, reciprocalRankFusion } from "../../src/retrieval.ts";

describe("reciprocal rank fusion (SPEC 3.1 step 4)", () => {
  it("ranks an item found by both lists above items found by one", () => {
    const r = reciprocalRankFusion([["a", "b", "c"], ["d", "b", "e"]]);
    expect(r[0]!.id).toBe("b");
  });
  it("scores 1/(k+rank) summed over lists, with k=60 by default", () => {
    const r = reciprocalRankFusion([["a", "b"], ["b"]]);
    expect(r.find((x) => x.id === "b")!.score).toBeCloseTo(1 / 62 + 1 / 61, 10);
    expect(r.find((x) => x.id === "a")!.score).toBeCloseTo(1 / 61, 10);
  });
  it("honours k and limit and returns scores in descending order", () => {
    const r = reciprocalRankFusion([["a", "b", "c", "d"], ["d", "c", "b", "a"]], { k: 10, limit: 3 });
    expect(r).toHaveLength(3);
    expect(r.map((x) => x.score)).toEqual([...r.map((x) => x.score)].sort((x, y) => y - x));
  });
  it("breaks ties by the order of the first list, so results are repeatable", () => {
    expect(reciprocalRankFusion([["a", "b"], ["b", "a"]]).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("handles an empty list and one list alone", () => {
    expect(reciprocalRankFusion([[], []])).toEqual([]);
    expect(reciprocalRankFusion([["x", "y"]]).map((x) => x.id)).toEqual(["x", "y"]);
  });
});

describe("keyword list (SPEC 3.1 step 4: BM25 in the Worker, because D1 full-text search is not verified)", () => {
  const chunks = [
    { id: "C1", text: "Labour on a repair is covered for 12 months from the repair date." },
    { id: "C2", text: "A call-out fee of 49 dollars is charged for every visit." },
    { id: "C3", text: "Heat pump installations take four hours and need two technicians." },
  ];
  it("puts the chunk that shares the question's rare words first", () => expect(keywordRank("How long is the labour warranty on a repair?", chunks)[0]).toBe("C1"));
  it("ignores filler words, so a question of only filler matches nothing", () => expect(keywordRank("what is the", chunks)).toEqual([]));
  it("returns only chunks with at least one shared term, and respects the limit", () => {
    expect(keywordRank("call-out fee", chunks)).toEqual(["C2"]);
    expect(keywordRank("repair visit technicians", chunks, 2)).toHaveLength(2);
  });
  it("is empty for no chunks and repeatable", () => {
    expect(keywordRank("labour", [])).toEqual([]);
    expect(keywordRank("labour repair", chunks)).toEqual(keywordRank("labour repair", chunks));
  });
});

describe("the second search (SPEC 3.1 step 5b): findMore adds what the first six lacked", () => {
  const all = ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"].map((id, i) => ({ id, doc_id: 1, page: i + 1, heading: "h", text: `text about topic ${id}` }));
  const deps = (order: string[]) => ({
    embedder: { id: "e", dimensions: 2, embed: async () => ({ vectors: [[1, 0]], usage: { inputTokens: 1 } }) },
    store: { remove: async () => {}, upsert: async () => {}, query: async () => order.map((id) => ({ id, score: 1 })) },
    reranker: { id: "r", rerank: async (_q: string, p: { id: string }[], k: number) => p.slice(0, k).map((x) => ({ id: x.id, score: 1 })) },
  });
  it("keeps the first chunks in their order and appends new ones after them", async () => {
    const have = all.slice(0, 3);
    const out = await findMore("price list", have, all, deps(["C7", "C1", "C8", "C2", "C9"]), { extra: 2 });
    expect(out.map((c) => c.id)).toEqual(["C1", "C2", "C3", "C7", "C8"]);
  });
  it("never adds a chunk it already has, and adds at most `extra` (4 by default)", async () => {
    const out = await findMore("q", all.slice(0, 2), all, deps(["C3", "C4", "C5", "C6", "C7", "C8"]));
    expect(out).toHaveLength(6);
    expect(new Set(out.map((c) => c.id)).size).toBe(out.length);
  });
  it("returns the first chunks unchanged when the search finds nothing new", async () => {
    const have = all.slice(0, 2);
    expect((await findMore("q", have, all, deps(["C1", "C2"]))).map((c) => c.id)).toEqual(["C1", "C2"]);
  });
});

// Retest row 34; finding 14 of the independent review (2026-12-30): no test noticed when this was gone.
it("the first find by words, and by meaning, is always among the passages the model gets, in the second search too", async () => {
  const all = Array.from({ length: 30 }, (_, i) => ({ id: `C${i + 1}`, doc_id: 1, page: i + 1, heading: "", text: i === 29 ? "industrial restaurant kitchens" : `appliance repair number ${i + 1}` }));
  const deps = { embedder: { id: "fake:e", dims: 1, embed: async () => ({ vectors: [[1]], usage: { inputTokens: 1 } }) }, store: { query: async () => all.slice(0, 20).map((c, i) => ({ id: c.id, score: 1 - i / 100 })) }, reranker: { id: "fake:r", rerank: async (_q: string, d: { id: string }[], k: number) => [...d].sort((a, b) => Number(b.id === "C15") - Number(a.id === "C15")).filter((x) => x.id !== "C30" && x.id !== "C1").slice(0, k).map((x, i) => ({ id: x.id, score: -i })) } } as unknown as Parameters<typeof findChunks>[2];
  const ids = (await findChunks("industrial restaurant repair", all, deps)).map((c) => c.id);
  expect(ids).toHaveLength(6); expect(ids).toContain("C30"); expect(ids).toContain("C1");
  const have = all.slice(20, 26), more = (await findMore("industrial restaurant repair", have, all, deps)).slice(have.length).map((c) => c.id);
  expect(more).toHaveLength(4); expect(more).toContain("C30"); expect(more).toContain("C1");
});
