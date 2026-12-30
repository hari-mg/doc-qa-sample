// Indexes a whole folder of PDFs into the vector store and the page store: the first start of a local copy, and the tests. Changing what is loaded is src/documents.ts.
// The folder is read through a `FolderSource`, so the same code runs in Node (a directory) and in the Worker's test runtime (static assets).
import { extractText, getDocumentProxy } from "unpdf";
import { chunkPages } from "./chunker.ts";
import { embedChunks } from "./documents.ts";
import type { Embedder, VectorStore } from "./ports/model.ts";
import type { Chunk, PageText } from "./types.ts";

/** Where the PDFs come from. `manifest` is the folder's manifest.json, when it has one (it maps each PDF to its document id). */
export type FolderSource = { pdfNames(): Promise<string[]>; bytes(name: string): Promise<Uint8Array>; manifest(): Promise<{ id: number; pdf_path: string }[] | null> };
/** Where page text and chunk text are kept for the Worker to read at question time (D1 in the demo). */
export type PageStore = { save(pages: PageText[], chunks: Chunk[]): Promise<void> };

/** The vector index's name carries the embedder id, so two embedders never mix (SPEC section 8). */
export function vectorIndexName(embedder: Embedder): string {
  return `doc-qa-${embedder.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;
}

/** The text of a PDF, page by page. `lines` keeps the line ends, for the page view. */
export async function readPdf(bytes: Uint8Array): Promise<{ text: string; lines: string }[]> {
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false });
  return text.map((lines) => ({ lines, text: lines.replace(/\s+/g, " ").trim() }));
}

export async function ingestFolder(
  dir: string,
  deps: { embedder: Embedder; store: VectorStore; pageStore?: PageStore; source?: FolderSource },
): Promise<{ documents: number; pages: PageText[]; chunks: Chunk[] }> {
  // The Node reader is imported by a computed name so the Worker bundle never pulls in node:fs; the Worker always passes `source`.
  const nodeReader = "./ingest-node.ts";
  const source = deps.source ?? ((await import(/* @vite-ignore */ nodeReader)) as typeof import("./ingest-node.ts")).nodeFolderSource(dir);
  const manifest = await source.manifest();
  const idByFile = new Map((manifest ?? []).map((m) => [m.pdf_path.split("/").pop()!, m.id]));
  const names = (await source.pdfNames()).filter((n) => n.toLowerCase().endsWith(".pdf")).sort();
  let nextId = Math.max(0, ...idByFile.values()) + 1;
  const pages: PageText[] = [];
  for (const name of names) {
    const docId = idByFile.get(name) ?? nextId++;
    (await readPdf(await source.bytes(name))).forEach(({ text }, i) => pages.push({ doc_id: docId, page: i + 1, text }));
  }
  pages.sort((a, b) => a.doc_id - b.doc_id || a.page - b.page);
  const chunks = chunkPages(pages);
  await embedChunks(chunks, deps);
  if (deps.pageStore) await deps.pageStore.save(pages, chunks);
  return { documents: new Set(pages.map((p) => p.doc_id)).size, pages, chunks };
}

/** Reads the PDFs through a static-assets binding (the Worker's own `public/` folder), listing them from manifest.json. */
export function assetsFolderSource(assets: { fetch(input: string): Promise<Response> }, prefix = "/docs"): FolderSource {
  const manifest = async () => {
    const res = await assets.fetch(`https://assets.local${prefix}/manifest.json`);
    return res.ok ? ((await res.json()) as { id: number; pdf_path: string }[]) : null;
  };
  return {
    manifest,
    pdfNames: async () => ((await manifest()) ?? []).map((m) => m.pdf_path.split("/").pop()!),
    bytes: async (name) => {
      const res = await assets.fetch(`https://assets.local${prefix}/${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error(`could not read ${name}: HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

/** Saves pages and chunks to D1 (the tables of migrations/0001_init.sql). Replaces what is there, so re-indexing is safe. */
export function d1PageStore(db: D1Database): PageStore {
  return {
    async save(pages, chunks) {
      const stmts = [
        db.prepare("DELETE FROM pages"), db.prepare("DELETE FROM chunks"),
        ...pages.map((p) => db.prepare("INSERT INTO pages (doc_id, page, text) VALUES (?, ?, ?)").bind(p.doc_id, p.page, p.text)),
        ...chunks.map((c) => db.prepare("INSERT INTO chunks (id, doc_id, page, heading, text) VALUES (?, ?, ?, ?, ?)").bind(c.id, c.doc_id, c.page, c.heading, c.text)),
      ];
      for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
    },
  };
}
