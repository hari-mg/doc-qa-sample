import { describe, expect, it } from "vitest";
import { findChunks, findMore, keywordRank, reciprocalRankFusion } from "../../src/retrieval.ts";

describe("reciprocal rank fusion", () => {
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

describe("keyword list", () => {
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

describe("the second search: findMore adds what the first six lacked", () => {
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

describe("two versions of one document (B1, E10)", () => {
  const all = [
    { id: "N1", doc_id: 2, page: 4, heading: "How to make a claim", text: "How to make a claim. If you miss the claim window you can still book a repair at normal rates.", other_versions: [3] },
    { id: "N2", doc_id: 2, page: 1, heading: "Lengths", text: "Labour is covered for twelve months.", other_versions: [3] },
    { id: "O1", doc_id: 3, page: 1, heading: "Lengths", text: "Labour is covered for ninety days.", other_versions: [2] },
    { id: "O2", doc_id: 3, page: 2, heading: "How to claim", text: "If you miss the claim window, your claim is not valid.", other_versions: [2] },
    { id: "P1", doc_id: 5, page: 1, heading: "Prices", text: "A standard call-out is $89, also when you book late." },
  ];
  const deps = { embedder: { id: "e", dimensions: 1, embed: async () => ({ vectors: [[1]], usage: { inputTokens: 0, outputTokens: 0 } }) }, store: { query: async () => [{ id: "N1", score: 1 }, { id: "P1", score: 0.5 }] }, reranker: { rerank: async (_q: string, c: { id: string }[], k: number) => c.slice(0, k).map((x) => ({ id: x.id, score: 1 })) } } as unknown as Parameters<typeof findChunks>[2];
  it("when only one is found, the passage of the other on the same matter comes with it", async () => {
    const got = await findChunks("too late to book", all, deps, { topK: 2 });
    expect(got.map((c) => c.id)).toEqual(["N1", "P1", "O2"]);
  });
  it("the question chooses it, not a page that only looks like the one found; a question in another language falls back on the page found", async () => {
    const more = [
      { id: "N9", doc_id: 2, page: 4, heading: "How to make a claim", text: "We visit within 3 business days once we approve. Version history: version 3, 2026 onward, twelve months. Version 2, 2025, ninety days.", other_versions: [3] },
      { id: "O7", doc_id: 3, page: 3, heading: "Why replaced", text: "Version history: version 3, 2026 onward, twelve months. Version 2, 2025, ninety days.", other_versions: [2] },
      { id: "O8", doc_id: 3, page: 2, heading: "How to claim", text: "When a claim is approved we visit within 7 days.", other_versions: [2] },
      { id: "O9", doc_id: 3, page: 1, heading: "Not covered", text: "Filters, hoses and bulbs are left out.", other_versions: [2] },
    ];
    const found = { ...deps, store: { query: async () => [{ id: "N9", score: 1 }] } } as unknown as typeof deps;
    expect((await findChunks("how fast is the visit once approved", more, found, { topK: 1 })).map((c) => c.id)).toEqual(["N9", "O8"]);
    expect((await findChunks("¿cuánto tardan?", more, found, { topK: 1 })).map((c) => c.id)).toEqual(["N9", "O7", "O8"]);
  });
  it("nothing is added when both are there, or when the document has one version", async () => {
    const both = { ...deps, store: { query: async () => [{ id: "N2", score: 1 }, { id: "O1", score: 0.9 }] } } as unknown as typeof deps;
    expect((await findChunks("zzz", all, both, { topK: 2 })).map((c) => c.id)).toEqual(["N2", "O1"]);
    const one = { ...deps, store: { query: async () => [{ id: "P1", score: 1 }] } } as unknown as typeof deps;
    expect((await findChunks("zzz", all, one, { topK: 2 })).map((c) => c.id)).toEqual(["P1"]);
  });
  it("the second search does the same, and counts what is there already", async () => {
    const late = { ...deps, store: { query: async () => [{ id: "N1", score: 1 }] } } as unknown as typeof deps;
    expect((await findMore("zzz", [all[4]!], all, late, { extra: 1 })).map((c) => c.id)).toEqual(["P1", "N1", "O2"]);
    expect((await findMore("zzz", [all[2]!], all, late, { extra: 1 })).map((c) => c.id)).toEqual(["O1", "N1"]);
  });
});

// 31 Dec, part 2, item 4: "My fridge is 16 years old, can you fix it?" brought the warranty alone, and the answer left out that the first visit is for diagnosis only.
describe("a rule for old appliances that stands in two documents", () => {
  const all = [
    { id: "W1", doc_id: 2, page: 3, heading: "Older appliances", text: "Repairs to appliances older than 15 years carry a labour warranty of 90 days." },
    { id: "O1", doc_id: 3, page: 1, heading: "Older appliances", text: "Repairs to appliances older than 10 years carry no warranty.", other_versions: [2] },
    { id: "B1", doc_id: 6, page: 2, heading: "Older appliances", text: "If the appliance is older than 15 years, the first visit is diagnosis only." },
    { id: "B2", doc_id: 6, page: 3, heading: "Late", text: "We will call you when we run late." },
    { id: "P1", doc_id: 5, page: 1, heading: "Prices", text: "A standard call-out is $89." },
  ];
  const find = (ids: string[]) => ({ embedder: { id: "e", dimensions: 1, embed: async () => ({ vectors: [[1]], usage: { inputTokens: 0, outputTokens: 0 } }) }, store: { query: async () => ids.map((id, i) => ({ id, score: 1 - i / 10 })) }, reranker: { rerank: async (_q: string, c: { id: string }[], k: number) => c.slice(0, k).map((x, i) => ({ id: x.id, score: -i })) } }) as unknown as Parameters<typeof findChunks>[2];
  const got = async (q: string, ids: string[], topK = 1) => (await findChunks(q, all, find(ids), { topK })).map((c) => c.id);
  it("both come when the visitor's is that old, however the age is said", async () => {
    for (const q of ["zzz 16 years old", "zzz 18-yr-old", "zzz from 2004", "zzz twenty years", "zzz seit 17 Jahren", "zzz de 2003"]) expect(await got(q, ["W1"]), q).toEqual(["W1", "B1"]);
    expect(await got("zzz 16 years old", ["B1"])).toEqual(["B1", "W1"]);
  });
  it("neither when it is not, or no age is said, or both are there already", async () => {
    for (const q of ["zzz 12 years old", "zzz 15 years old", "zzz old", "zzz from 2019", "zzz $16"]) expect(await got(q, ["W1"]), q).toEqual(["W1"]);
    expect(await got("zzz 16 years old", ["W1", "B1"], 2)).toEqual(["W1", "B1"]);
  });
  it("when the search brings neither, both come", async () => expect((await got("zzz 16 years old", ["P1"])).slice(1).sort()).toEqual(["B1", "W1"]));
});
