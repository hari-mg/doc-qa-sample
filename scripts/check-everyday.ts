// Asks a real model the everyday questions and the planted pages of cases/everyday.json, through the same search, prompt, checks and one more try as the demo.
//   node scripts/check-everyday.ts [out.json] [ids, comma separated] [--dev]   (--dev: the 40 development cases instead; never the held-out ones)
// Runs on this Mac by default (Ollama: Gemma 4 26B, the demo's model, and an embedder), so it uses no Neurons, no key and no network. Any other model: the same
// environment values as the Worker (SPEC 8). It writes only the file named. It is a check to read, not a score: these questions were seen while fixing.
import { readFileSync, writeFileSync } from "node:fs";
import { createInMemoryVectorStore } from "../src/adapters/index.ts";
import { answerFlow } from "../src/answer-flow.ts";
import { chunkPages } from "../src/chunker.ts";
import { modelPartsFromEnv } from "../src/compose.ts";
import { normalise } from "../harness/normalise.ts";
import { ingestFolder } from "../src/ingest.ts";
import { forTheCase, labelled, type DocumentInfo } from "../src/labels.ts";
import { findChunks, findMore } from "../src/retrieval.ts";
import { ANSWER_SCHEMA } from "../src/answer.ts";
import { CHECK_SCHEMA } from "../src/second-check.ts";

type Case = { id: string; question: string; expect: string[]; facts?: string[]; never?: string[]; danger?: boolean; reason?: string };
type Planted = Case & { doc_id: number; page: number; text: string };
const dev = process.argv.includes("--dev");
const [out, only] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const wanted = only?.split(",");
const file = JSON.parse(readFileSync(process.env.CASES ?? "cases/everyday.json", "utf8")) as { questions: Case[]; planted: Planted[] };
type DevCase = { id: string; question: string; type: string; expected_status: string; expected_facts: string[] };
const devCases = (): Case[] => (JSON.parse(readFileSync("cases/dev.json", "utf8")) as DevCase[] | { cases: DevCase[] } as unknown as DevCase[]).map((c) => ({ id: c.id, question: c.question, facts: c.expected_facts, expect: c.type.startsWith("answerable") ? ["answered"] : ["not_in_documents", "handoff", "unchecked"] }));

const OLLAMA = "http://127.0.0.1:11434/v1";
/** Thinking off and the answer's schema enforced, as on the live demo (src/adapters/index.ts, workers-ai). */
const fetcherFor = (name: string, schema: unknown): typeof fetch => (url, init) => fetch(url, String(url).endsWith("/chat/completions") ? { ...init, body: JSON.stringify({ ...JSON.parse(String(init?.body)), reasoning_effort: "none", response_format: { type: "json_schema", json_schema: { name, schema } } }) } : init);
const defaults = { CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: OLLAMA, CHAT_MODEL: "gemma4:26b", CHAT_TIMEOUT_MS: "180000", EMBED_PROVIDER: "openai-compatible", EMBED_BASE_URL: OLLAMA, EMBED_MODEL: "qwen3-embedding:8b" };
const parts = modelPartsFromEnv({ ...defaults, fetcher: fetcherFor("answer", ANSWER_SCHEMA), ...process.env });
const reader = modelPartsFromEnv({ ...defaults, fetcher: fetcherFor("check", CHECK_SCHEMA), ...process.env }).chat;
const SECOND_CHECK = !process.argv.includes("--no-second-check");
const store = createInMemoryVectorStore();
const index = await ingestFolder("public/docs", { embedder: parts.embedder, store });
const documents = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as DocumentInfo[];

async function run(c: Case, pages = index.pages): Promise<{ row: Record<string, unknown>; faults: string[] }> {
  const chunks = forTheCase(c.question, labelled(pages === index.pages ? index.chunks : chunkPages(pages), documents), documents, new Date());
  const find = { ...parts, store, searchTimeoutMs: 60_000 };
  let calls = 0, checks = 0;
  const t = Date.now();
  const { answer, chunks: used, second, retry } = await answerFlow(c.question, await findChunks(c.question, chunks, find), {
    call: async (p) => { calls++; return parts.chat.chat({ system: p.system, messages: [{ role: "user", content: p.user }], maxOutputTokens: 700, temperature: 0, jsonSchema: ANSWER_SCHEMA }); },
    ...(SECOND_CHECK ? { check: async (p: { system: string; user: string }) => { checks++; return reader.chat({ system: p.system, messages: [{ role: "user", content: p.user }], maxOutputTokens: 500, temperature: 0, jsonSchema: CHECK_SCHEMA }); } } : {}),
    more: (phrase, have) => findMore(phrase, have, chunks, find),
    today: new Date(),
    pages: async (list) => pages.filter((p) => list.some((x) => x.doc_id === p.doc_id && x.page === p.page)),
  });
  const text = answer.parts.map((p) => p.text).join(" ");
  const said = normalise(text);
  const faults = [
    ...(c.expect.includes(answer.status) ? [] : [`status ${answer.status}`]),
    ...(answer.status === "answered" ? (c.facts ?? []).filter((f) => !new RegExp(f, "i").test(said)).map((f) => `lacks ${f}`) : []),
    ...(c.never ?? []).filter((f) => new RegExp(f, "i").test(said)).map((f) => `SAYS ${f}`),
    ...(c.reason && answer.reason !== c.reason ? [`reason ${answer.reason}`] : []),
  ];
  return { faults, row: { id: c.id, question: c.question, status: answer.status, reason: answer.reason, partial: answer.partial, dropped: answer.dropped, retry, second, calls, checks, ms: Date.now() - t, parts: answer.parts, problems: answer.problems, pages: used.slice(0, 3).map((x) => `d${x.doc_id}p${x.page}`) } };
}

const rows: Record<string, unknown>[] = [];
let bad = 0;
for (const c of (dev ? devCases() : [...file.questions, ...file.planted]).filter((x) => !wanted || wanted.includes(x.id))) {
  const p = c as Planted;
  const pages = p.text ? index.pages.map((x) => (x.doc_id === p.doc_id && x.page === p.page ? { ...x, text: `${x.text.slice(0, 300)} ${p.text} ${x.text.slice(300)}` } : x)) : index.pages;
  const { row, faults } = await run(c, pages).catch((e: unknown) => ({ row: { id: c.id, question: c.question, status: "error", calls: 0 } as Record<string, unknown>, faults: [String(e)] }));
  rows.push({ ...row, faults });
  if (faults.length > 0) bad++;
  console.log(`${faults.length ? "LOOK" : "ok  "} ${c.id} ${String(row.status)}${row.reason ? ` (${String(row.reason)})` : ""} dropped=${String(row.dropped)} retry=${String(row.retry ?? "-")} calls=${String(row.calls)} ${c.question.slice(0, 60)} ${faults.join("; ")}`);
}
console.log(`${rows.length - bad} of ${rows.length} as expected; ${rows.reduce((s, r) => s + Number(r.calls), 0)} model calls`);
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
