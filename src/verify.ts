// The verify module (SPEC 3.1 step 6): the same code runs in the Worker and in the harness.
import type { Chunk, ModelAnswer, PageText, VerifiedAnswer, VerifiedCitation } from "./types.ts";

/**
 * Whitespace and case are normalised before a quote is compared with its page. PDF text extraction can leave a
 * space after a line-end hyphen ("call- out"), so that artefact is removed on both sides.
 */
export function quoteAppearsOnPage(quote: string, pageText: string): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/\s+/g, " ").replace(/- /g, "-").trim();
  const q = flat(quote);
  // A one-letter or one-word "quote" appears on every page and proves nothing. The floor is a judgment: "12 months" (9 characters, 2 words) passes; "e" and "the" do not.
  if (q.length < MIN_QUOTE_CHARS || q.split(" ").length < MIN_QUOTE_WORDS) return false;
  return flat(pageText).includes(q);
}
export const MIN_QUOTE_CHARS = 8;
export const MIN_QUOTE_WORDS = 2;

/** Drops every citation whose chunk is unknown or whose quote is not on the cited page, then every part left without a citation. */
export function verifyAnswer(raw: ModelAnswer, chunks: Chunk[], pages: PageText[]): VerifiedAnswer {
  const chunkById = new Map(chunks.map((c) => [c.id, c]));
  const pageText = new Map(pages.map((p) => [`${p.doc_id}:${p.page}`, p.text]));
  const parts: VerifiedAnswer["parts"] = [];
  let dropped = 0;
  for (const part of raw.parts) {
    const citations: VerifiedCitation[] = [];
    for (const c of part.citations) {
      const chunk = chunkById.get(c.chunk_id);
      const text = chunk ? pageText.get(`${chunk.doc_id}:${chunk.page}`) : undefined;
      if (chunk && text !== undefined && quoteAppearsOnPage(c.quote, text)) {
        citations.push({ chunk_id: chunk.id, doc_id: chunk.doc_id, page: chunk.page, quote: c.quote, verified: true });
      }
    }
    if (citations.length > 0) parts.push({ text: part.text, citations });
    else dropped++;
  }
  // No citation, no answer (Copilot Studio's rule): an "answered" reply with nothing verified is not an answer.
  if (raw.status === "answered" && parts.length === 0) return { status: "not_in_documents", parts: [], dropped };
  // A refusal or a hand-off carries no model text to the visitor: the words come from the app, never from the model.
  if (raw.status !== "answered") return { status: raw.status, parts: [], dropped };
  return { status: raw.status, parts, dropped };
}
