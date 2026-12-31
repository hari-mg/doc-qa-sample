// Find (SPEC 3.1 step 4): the meaning list and the keyword list, merged by reciprocal rank fusion, then re-ranked.
import { QuotaExceeded, withTimeout } from "./errors.ts";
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
/** "draining", "drained" and "drains" all count as "drain" (light on purpose: whole words of five letters or more, English endings only). */
const stem = (w: string): string => {
  if (w.length < 5 || /\d/.test(w)) return w;
  const cut = w.replace(/(?:ies)$/, "y").replace(/(?:ing|ed)$/, "").replace(/(?<=[^s])s$/, "");
  return (cut.length >= 3 ? cut : w).replace(/([bdgklmnprt])\1$/, "$1").replace(/e$/, "");
};
const terms = (text: string): string[] => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w)).map(stem);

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

type FindDeps = { embedder: Embedder; store: VectorStore; reranker: Reranker; /** How long the search models may take, each. */ searchTimeoutMs?: number;
  /** Go on by words, or with nothing found, when the search models fail or their daily allowance is used up: the answer model does not draw on it. */ withoutAllowance?: boolean;
  /** Told what a search used, for the cap, and which part failed, for the log. */ onSearch?(use: { embedChars: number; rerankChars: number; failed: ("meaning" | "rerank")[] }): void };
const SEARCH_TIMEOUT_MS = 4_000;

/**
 * The whole find step: embed the question, match by meaning and by keywords, fuse, take the top 20, re-rank, return the best `topK` chunks.
 * The search models have a time limit, and the search goes on without one that fails: keywords alone, or the fused order (review finding 20).
 * A used-up allowance is passed on when the answer model draws on the same one and would fail the same way (`withoutAllowance` off).
 */
export async function findChunks(question: string, all: Chunk[], deps: FindDeps, opts: { fuse?: number; topK?: number } = {}): Promise<Chunk[]> {
  const byId = new Map(all.map((c) => [c.id, c]));
  const ms = deps.searchTimeoutMs ?? SEARCH_TIMEOUT_MS;
  const failed: ("meaning" | "rerank")[] = [];
  let embedChars = 0, rerankChars = 0;
  const orElse = async <T>(part: "meaning" | "rerank", work: () => Promise<T>, other: T): Promise<T> => {
    try { return await withTimeout(work(), ms, `search (${part})`); } catch (e) {
      if (e instanceof QuotaExceeded && !deps.withoutAllowance) throw e;
      console.error(`search: ${part} failed, going on without it`, e);
      failed.push(part);
      return other;
    }
  };
  try {
    const keywords = keywordRank(question, all, 20);
    const meaning = await orElse("meaning", async () => {
      embedChars = question.length;
      const { vectors } = await deps.embedder.embed([question]);
      return (await deps.store.query(vectors[0]!, 20)).map((m) => m.id).filter((id) => byId.has(id));
    }, [] as string[]);
    const fused = reciprocalRankFusion([meaning, keywords], { limit: opts.fuse ?? 20 }).map((f) => byId.get(f.id)).filter((c): c is Chunk => c !== undefined);
    // Without the allowance the question still goes to the answer model: it names a search phrase in the documents' own words, and that finds the page ("¿Cuánto dura la garantía?").
    if (fused.length === 0) { if (failed.length > 0 && !deps.withoutAllowance) throw new Error("the search found nothing without its meaning part"); return []; }
    const topK = opts.topK ?? 6;
    const inOrder = fused.slice(0, topK).map((c, i) => ({ id: c.id, score: -i }));
    const ranked = await orElse("rerank", () => {
      rerankChars = fused.reduce((s, c) => s + c.text.length + question.length, 0);
      return deps.reranker.rerank(question, fused.map((c) => ({ id: c.id, text: c.text })), topK);
    }, inOrder);
    const best = ranked.map((r) => byId.get(r.id)).filter((c): c is Chunk => c !== undefined);
    // The first find of each list is always among them: "industrial dishwasher in our restaurant" puts the page on commercial equipment first by its words and far down by meaning (retest row 34).
    // So is a passage the case needs whatever its rank: the one row on a repair older than every version.
    const firsts = [...all.filter((c) => c.needed).map((c) => c.id), keywords[0], meaning[0]].map((id) => (id === undefined ? undefined : byId.get(id))).filter((c): c is Chunk => c !== undefined && !best.includes(c));
    return topK > 2 && firsts.length > 0 ? [...best.slice(0, topK - new Set(firsts).size), ...new Set(firsts)] : best;
  } finally { deps.onSearch?.({ embedChars, rerankChars, failed }); }
}

/**
 * The second search (SPEC 3.1 step 5b): the model named a fact the first chunks do not show. Search once more for that phrase and append up to `extra`
 * chunks the first pass did not have. The first chunks keep their order, so the second prompt reads as the first one plus a few more excerpts.
 */
export async function findMore(query: string, have: Chunk[], all: Chunk[], deps: FindDeps, opts: { extra?: number } = {}): Promise<Chunk[]> {
  const extra = opts.extra ?? 4;
  const seen = new Set(have.map((c) => c.id));
  // Searched among the passages it does not have yet, so all `extra` places go to new ones, the first find of each list included.
  const added = await findChunks(query, all.filter((c) => !seen.has(c.id)), deps, { topK: extra });
  return [...have, ...added];
}
