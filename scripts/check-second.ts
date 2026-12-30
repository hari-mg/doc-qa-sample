// How well the second check (src/second-check.ts) tells a wrong point from a right one, on the sentences of cases/second-check.json.
//   node scripts/check-second.ts [--fresh] [--runs=2]     (on this Mac by default, as scripts/check-everyday.ts; CHAT_* values change the model)
import { readFileSync } from "node:fs";
import { chunkPages } from "../src/chunker.ts";
import { modelPartsFromEnv } from "../src/compose.ts";
import { readPdf } from "../src/ingest.ts";
import { labelled, type DocumentInfo } from "../src/labels.ts";
import { buildCheck, CHECK_SCHEMA, parseCheck } from "../src/second-check.ts";
import type { PageText } from "../src/types.ts";
import { quoteAppearsOnPage } from "../src/verify.ts";

type Row = { right: boolean; question: string; point: string; doc_id: number; page: number; quote: string };
const set = process.argv.includes("--fresh") ? "fresh" : "work", runs = Number(process.argv.find((a) => a.startsWith("--runs="))?.slice(7) ?? 1);
const rows = (JSON.parse(readFileSync(process.env.POINTS ?? "cases/second-check.json", "utf8")) as Record<"work" | "fresh", Row[]>)[set];
const documents = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as (DocumentInfo & { pdf_path: string })[];
const pages: PageText[] = [];
for (const d of documents) (await readPdf(new Uint8Array(readFileSync(`public/${d.pdf_path}`)))).forEach((p, i) => pages.push({ doc_id: d.id, page: i + 1, text: p.text }));
const chunks = labelled(chunkPages(pages), documents);
const fetcher: typeof fetch = (url, init) => fetch(url, { ...init, body: JSON.stringify({ ...JSON.parse(String(init?.body)), reasoning_effort: "none", response_format: { type: "json_schema", json_schema: { name: "check", schema: CHECK_SCHEMA } } }) });
const { chat } = modelPartsFromEnv({ ...{ CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: "http://127.0.0.1:11434/v1", CHAT_MODEL: "gemma4:26b", CHAT_TIMEOUT_MS: "120000", EMBED_PROVIDER: "fake" }, fetcher, ...process.env });
let caught = 0, kept = 0, wrong = 0, right = 0, tokensIn = 0, tokensOut = 0, ms = 0;
for (let run = 0; run < runs; run++) for (const r of rows) {
  const text = pages.find((p) => p.doc_id === r.doc_id && p.page === r.page)!.text;
  if (!quoteAppearsOnPage(r.quote, text)) throw new Error(`not on its page: ${r.quote}`);
  const chunk = chunks.find((c) => c.doc_id === r.doc_id && c.page === r.page)!;
  const p = buildCheck(r.question, [{ text: r.point, citations: [{ chunk_id: chunk.id, doc_id: r.doc_id, page: r.page, quote: r.quote, verified: true }] }], chunks, pages, new Date());
  const t = Date.now(), reply = await chat.chat({ system: p.system, messages: [{ role: "user", content: p.user }], maxOutputTokens: 300, temperature: 0, jsonSchema: CHECK_SCHEMA });
  ms += Date.now() - t; tokensIn += reply.usage.inputTokens; tokensOut += reply.usage.outputTokens;
  const v = parseCheck(reply.text, 1)[0], ok = v?.ok ?? true;
  if (r.right) { right++; if (ok) kept++; } else { wrong++; if (!ok) caught++; }
  if (ok !== r.right) console.log(`${r.right ? "LOST  " : "MISSED"} ${r.question} | ${r.point} | ${reply.text.replace(/\s+/g, " ").slice(0, 260)}`);
}
console.log(`${set}: wrong points caught ${caught} of ${wrong}; right points kept ${kept} of ${right}; ${Math.round(tokensIn / rows.length / runs)} tokens in and ${Math.round(tokensOut / rows.length / runs)} out each, ${Math.round(ms / rows.length / runs)} ms`);
