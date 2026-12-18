// Usage: npm run ingest -- <folder of PDFs>
// Reads every PDF in the folder page by page, splits each page into chunks that never cross a page, embeds them with the configured embedder
// (EMBED_PROVIDER and EMBED_MODEL; the default is the local fake) and stores them in an in-memory index, then prints what it found.
// This is the same function the Worker runs on the bundled documents. Loading a deployed index (Vectorize and D1) needs the Cloudflare account
// and happens at the first deploy.
import { createEmbedder, createInMemoryVectorStore } from "../src/adapters/index.ts";
import { ingestFolder, vectorIndexName } from "../src/ingest.ts";

const dir = process.argv[2];
if (!dir) { console.error("usage: npm run ingest -- <folder of PDFs>"); process.exit(2); }
const embedder = createEmbedder(process.env as Record<string, string>);
const started = Date.now();
const r = await ingestFolder(dir, { embedder, store: createInMemoryVectorStore() });
const perDoc = new Map<number, { pages: number; chunks: number }>();
for (const p of r.pages) perDoc.set(p.doc_id, { pages: (perDoc.get(p.doc_id)?.pages ?? 0) + 1, chunks: 0 });
for (const c of r.chunks) perDoc.get(c.doc_id)!.chunks++;
console.log(`index   ${vectorIndexName(embedder)}   (embedder ${embedder.id}, ${embedder.dimensions} numbers per chunk)`);
for (const [id, v] of perDoc) console.log(`doc ${String(id).padStart(2)}   ${String(v.pages).padStart(2)} pages   ${String(v.chunks).padStart(3)} chunks`);
console.log(`done: ${r.documents} documents, ${r.pages.length} pages, ${r.chunks.length} chunks in ${((Date.now() - started) / 1000).toFixed(1)} s (every chunk stays inside one page)`);
