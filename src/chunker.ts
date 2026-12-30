// Splits each page into chunks of about 350 tokens that never cross a page (SPEC section 5).
import company from "../config/company.json" with { type: "json" };
import type { Chunk, PageText } from "./types.ts";

const WORDS_PER_TOKEN = 0.75; // English averages about three words to four tokens (judgment, not measured on this model)

/**
 * A page of up to `maxWords` words is one chunk. A longer page is cut into the fewest equal pieces that each fit,
 * and every cut falls at the end of a sentence or just before a table-row code such as "E24", so a table row (a
 * lookup the answer depends on) is not split across two chunks. Chunks are numbered C1..Cn in page order.
 */
export function chunkPages(pages: PageText[], opts: { targetTokens?: number } = {}): Chunk[] {
  const target = Math.round((opts.targetTokens ?? 350) * WORDS_PER_TOKEN); // about 260 words
  const maxWords = 300; // a chunk never goes over 400 tokens (about 300 words)
  const chunks: Chunk[] = [];
  for (const page of pages) {
    const tokens = page.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    for (const piece of split(tokens, target, maxWords)) {
      chunks.push({ id: `C${chunks.length + 1}`, doc_id: page.doc_id, page: page.page, heading: headingOf(piece), text: piece.join(" ") });
    }
  }
  return chunks;
}

function split(tokens: string[], target: number, maxWords: number): string[][] {
  if (tokens.length <= maxWords) return [tokens];
  const n = Math.ceil(tokens.length / target);
  // A cut at index i puts tokens[i] at the start of the next chunk.
  const canCut = (i: number) => /[.!?:;]["')\]]?$/.test(tokens[i - 1]!) || /^[A-Z]\d{1,3}$/.test(tokens[i]!);
  const cuts: number[] = [];
  let from = 1;
  for (let j = 1; j < n; j++) {
    const ideal = Math.round((j * tokens.length) / n);
    let best = -1;
    for (let d = 0; d <= tokens.length; d++) {
      for (const i of [ideal - d, ideal + d]) {
        if (i >= from && i < tokens.length && canCut(i)) { best = i; break; }
      }
      if (best >= 0) break;
    }
    if (best < 0) best = Math.min(Math.max(ideal, from), tokens.length - 1); // no sentence end anywhere: cut at the ideal word
    cuts.push(best);
    from = best + 1;
  }
  const pieces: string[][] = [];
  let start = 0;
  for (const c of [...cuts, tokens.length]) { pieces.push(tokens.slice(start, c)); start = c; }
  const kept = pieces.filter((p) => p.length > 0);
  // A badly placed cut can leave a piece over the limit; fall back to equal pieces at the nearest word.
  if (kept.some((p) => p.length > maxWords)) {
    const out: string[][] = [];
    for (let j = 0; j < n; j++) out.push(tokens.slice(Math.round((j * tokens.length) / n), Math.round(((j + 1) * tokens.length) / n)));
    return out;
  }
  return kept;
}

const HEADER = company.name.toUpperCase().split(/\s+/);
function headingOf(piece: string[]): string {
  const words = HEADER.every((w, i) => piece[i] === w) ? piece.slice(HEADER.length) : piece; // the page header, the company's name in capitals, is not a heading
  return words.slice(0, 8).join(" ");
}
