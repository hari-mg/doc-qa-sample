// The loaded documents: what is there, one document in (new or changed), one document out (review finding 6). Used by the Worker's /api/admin/documents, which `npm run ingest` calls.
// The Worker does the indexing, with its own search model and its own stores, so what is loaded can never disagree with what is searched.
import { chunkPages } from "./chunker.ts";
import type { Embedder, VectorStore } from "./ports/model.ts";
import type { Chunk } from "./types.ts";

type Stores = { db: D1Database; embedder: Embedder; store: VectorStore };
export type LoadedDocument = { doc_id: number; pages: number; hash: string };
/** D1 takes at most 2,000,000 bytes in one value (Cloudflare's limits page), and a document goes in as one, once as pages and once as passages with a little more around each. */
export const MAX_DOCUMENT_BYTES = 1_500_000;
export const tooLarge = (pages: string[]) => new TextEncoder().encode(JSON.stringify(pages)).length > MAX_DOCUMENT_BYTES;

/** The same text gives the same mark, in the command and in the Worker, so an unchanged document is left alone. */
export async function textHash(pages: string[]): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(pages)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadedDocuments(db: D1Database): Promise<LoadedDocument[]> {
  const rows = (await db.prepare("SELECT doc_id, text FROM pages ORDER BY doc_id, page").all<{ doc_id: number; text: string }>()).results;
  const byDoc = new Map<number, string[]>();
  for (const r of rows) byDoc.set(r.doc_id, [...(byDoc.get(r.doc_id) ?? []), r.text]);
  return Promise.all([...byDoc].map(async ([doc_id, pages]) => ({ doc_id, pages: pages.length, hash: await textHash(pages) })));
}

export async function embedChunks(chunks: Chunk[], { embedder, store }: Pick<Stores, "embedder" | "store">): Promise<void> {
  for (let i = 0; i < chunks.length; i += 32) {
    const batch = chunks.slice(i, i + 32);
    const { vectors } = await embedder.embed(batch.map((c) => c.text));
    await store.upsert(batch.map((c, j) => ({ id: c.id, vector: vectors[j]!, meta: { doc_id: c.doc_id, page: c.page } })));
  }
}

const chunkIds = async (db: D1Database, docId: number): Promise<string[]> => (await db.prepare("SELECT id FROM chunks WHERE doc_id = ?").bind(docId).all<{ id: string }>()).results.map((r) => r.id);

const clear = async (ids: string[], store: VectorStore) => { if (ids.length > 0) try { await store.remove(ids); } catch (e) { console.error(`${ids.length} old vectors could not be cleared`, e); } };

/**
 * Puts one document in, replacing the one with the same id. New vectors first, then the database in one transaction, then the old vectors go. If anything stops before the
 * transaction, the old text and its vectors are still there and the next run does it all again. After it, an old vector that could not be cleared points at no text, so it is never an answer.
 */
export async function putDocument(docId: number, pages: string[], { db, embedder, store }: Stores): Promise<{ pages: number; chunks: number; replaced: boolean }> {
  const old = await chunkIds(db, docId);
  const last = (await db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(id, 2) AS INTEGER)), 0) AS n FROM chunks").first<{ n: number }>())!.n;
  const chunks = chunkPages(pages.map((text, i) => ({ doc_id: docId, page: i + 1, text }))).map((c, i) => ({ ...c, id: `C${last + i + 1}` })); // new numbers, so an old passage is never taken for a new one
  await embedChunks(chunks, { embedder, store });
  try { await db.batch([
    db.prepare("DELETE FROM pages WHERE doc_id = ?").bind(docId), db.prepare("DELETE FROM chunks WHERE doc_id = ?").bind(docId),
    db.prepare("INSERT INTO pages (doc_id, page, text) SELECT ?1, key + 1, value FROM json_each(?2)").bind(docId, JSON.stringify(pages)),
    db.prepare("INSERT INTO chunks (id, doc_id, page, heading, text) SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.page'), json_extract(value, '$.heading'), json_extract(value, '$.text') FROM json_each(?2)").bind(docId, JSON.stringify(chunks)),
  ]); } catch (e) { await clear(chunks.map((c) => c.id), store); throw e; }
  await clear(old, store);
  return { pages: pages.length, chunks: chunks.length, replaced: old.length > 0 };
}

export async function removeDocument(docId: number, { db, store }: Omit<Stores, "embedder">): Promise<{ removed: boolean }> {
  const old = await chunkIds(db, docId);
  await db.batch([db.prepare("DELETE FROM pages WHERE doc_id = ?").bind(docId), db.prepare("DELETE FROM chunks WHERE doc_id = ?").bind(docId)]);
  await clear(old, store);
  return { removed: old.length > 0 };
}
