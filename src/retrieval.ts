// Find (SPEC 3.1 step 4): the meaning list and the keyword list, merged by reciprocal rank fusion, then re-ranked.
import type { Embedder, Reranker, VectorStore } from "./ports/model.ts";
import type { Chunk } from "./types.ts";

/** Score of an item = the sum over lists of 1 / (k + rank), rank counted from 1. Ties keep the order in which the items first appear. */
export function reciprocalRankFusion(lists: string[][], opts: { k?: number; limit?: number } = {}): { id: string; score: number }[] {
  const k = opts.k ?? 60;
  const score = new Map<string, number>();
  const first = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, i) => {
      score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1));
      if (!first.has(id)) first.set(id, first.size);
    });
  }
  const ranked = [...score].map(([id, s]) => ({ id, score: s }));
  ranked.sort((a, b) => (Math.abs(a.score - b.score) > 1e-12 ? b.score - a.score : first.get(a.id)! - first.get(b.id)!));
  return opts.limit === undefined ? ranked : ranked.slice(0, opts.limit);
}

const STOP = new Set(["a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how", "i", "if", "in", "is", "it", "my", "of", "on", "or", "the", "to", "we", "what", "when", "which", "who", "will", "with", "you", "your"]);
const terms = (text: string): string[] => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w));

/**
 * The keyword list (SPEC 3.1 step 4). D1's full-text search is not verified, so this scores in the Worker: BM25 over the chunk texts.
 * Returns chunk ids, best first, only chunks that share at least one term with the question.
 */
export function keywordRank(question: string, chunks: { id: string; text: string }[], limit = 20): string[] {
  const q = [...new Set(terms(question))];
  if (q.length === 0 || chunks.length === 0) return [];
  const docs = chunks.map((c) => { const t = terms(c.text); const tf = new Map<string, number>(); for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1); return { id: c.id, tf, len: t.length }; });
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length || 1;
  const df = new Map(q.map((w) => [w, docs.filter((d) => d.tf.has(w)).length]));
  const k1 = 1.2, b = 0.75;
  return docs
    .map((d) => ({ id: d.id, score: q.reduce((s, w) => { const f = d.tf.get(w) ?? 0; if (f === 0) return s; const n = df.get(w)!; const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)); return s + idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / avg)); }, 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, limit)
    .map((x) => x.id);
}

/** The whole find step: embed the question, match by meaning and by keywords, fuse, take the top 20, re-rank, return the best `topK` chunks. */
export async function findChunks(question: string, all: Chunk[], deps: { embedder: Embedder; store: VectorStore; reranker: Reranker }, opts: { fuse?: number; topK?: number } = {}): Promise<Chunk[]> {
  const byId = new Map(all.map((c) => [c.id, c]));
  const { vectors } = await deps.embedder.embed([question]);
  const meaning = (await deps.store.query(vectors[0]!, 20)).map((m) => m.id);
  const keywords = keywordRank(question, all, 20);
  const fused = reciprocalRankFusion([meaning, keywords], { limit: opts.fuse ?? 20 }).map((f) => byId.get(f.id)).filter((c): c is Chunk => c !== undefined);
  const ranked = await deps.reranker.rerank(question, fused.map((c) => ({ id: c.id, text: c.text })), opts.topK ?? 6);
  return ranked.map((r) => byId.get(r.id)).filter((c): c is Chunk => c !== undefined);
}

/**
 * The second search (SPEC 3.1 step 5b): the model named a fact the first chunks do not show. Search once more for that phrase and append up to `extra`
 * chunks the first pass did not have. The first chunks keep their order, so the second prompt reads as the first one plus a few more excerpts.
 */
export async function findMore(query: string, have: Chunk[], all: Chunk[], deps: { embedder: Embedder; store: VectorStore; reranker: Reranker }, opts: { extra?: number } = {}): Promise<Chunk[]> {
  const extra = opts.extra ?? 4;
  const found = await findChunks(query, all, deps, { topK: have.length + extra });
  const seen = new Set(have.map((c) => c.id));
  const added = found.filter((c) => !seen.has(c.id)).slice(0, extra);
  return [...have, ...added];
}
