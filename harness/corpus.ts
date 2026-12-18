// Reads the built PDFs the same way the indexer will (unpdf, one string per page), so every check uses the text that is really indexed.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { pageRef, type PageRef } from "./types.ts";

export type ManifestDoc = { id: number; slug: string; title: string; audience: "customers" | "staff"; version: string; superseded_by: number | null; pages: number; pdf_path: string };
export type Corpus = { docs: ManifestDoc[]; pages: Map<PageRef, string> };

export async function loadCorpus(publicDir = resolve("public")): Promise<Corpus> {
  const docs = JSON.parse(readFileSync(resolve(publicDir, "docs/manifest.json"), "utf8")) as ManifestDoc[];
  const pages = new Map<PageRef, string>();
  for (const d of docs) {
    const pdf = await getDocumentProxy(new Uint8Array(readFileSync(resolve(publicDir, d.pdf_path))));
    const { text } = await extractText(pdf, { mergePages: false });
    text.forEach((t, i) => pages.set(pageRef(d.id, i + 1), t.replace(/\s+/g, " ").trim()));
  }
  return { docs, pages };
}
