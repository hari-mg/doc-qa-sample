// Which document an excerpt comes from, and which case that document is for ("repairs completed in 2025", "the DW-400 dishwasher"). The list of documents
// (public/docs/manifest.json) says it once per document, and every excerpt carries it to the model, which picks the version that fits. Until 31 December 2026 code read the dates in a question and
// kept the other version out: that was written for a free model, and it hid the 2025 exceptions from an answer that names 2025.
import type { Chunk } from "./types.ts";

export type DocumentInfo = { id: number; title: string; audience?: string; superseded_by?: number | null; pages?: number;
  /** The one case the document's rules are for, in words, when it is not for everyone. */ applies_to?: string;
  /** The first and the last day its rules cover (YYYY-MM-DD), for a document that has versions: a record for its owner. Nothing in the app reads them; the model chooses the version from `applies_to`. */ applies_from?: string; applies_until?: string };

export function labelled(chunks: Chunk[], documents: DocumentInfo[]): Chunk[] {
  const byId = new Map(documents.map((d) => [d.id, d]));
  const others = (d: DocumentInfo) => documents.filter((o) => o.superseded_by === d.id || d.superseded_by === o.id).map((o) => o.id);
  return chunks.map((c) => {
    const d = byId.get(c.doc_id), other = d ? others(d) : [];
    return d ? { ...c, title: d.title, ...(d.applies_to ? { applies_to: d.applies_to } : {}), ...(d.audience === "staff" ? { staff: true } : {}), ...(other.length > 0 ? { other_versions: other } : {}) } : c;
  });
}

/** "Warranty policy, version 2 (2025), page 1. Only for: repairs completed in 2025." */
export const labelOf = (c: Chunk): string => c.title ? `${c.title}, page ${c.page}.${c.applies_to ? ` Only for: ${c.applies_to}.` : ""}${c.staff ? " Written for staff." : ""}` : "";
