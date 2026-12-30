// Usage: npm run ingest -- <folder of PDFs> [--dry-run] [--all] [--to <address>]
// The folder is the whole set: new files are added, changed files replaced, and files that are no longer in it removed. --dry-run only lists what would happen; --all sends every document again, for a new or emptied index.
// The app must be running, because it does the indexing with its own search model: by default the local one of `npm run dev:ollama`.
// Another copy: --to <its address>, with its key in HARNESS_KEY and LOAD_DOCUMENTS set to "on" there; then deploy, so the PDFs are served too.
import { parseArgs } from "node:util";
import { loadFolder } from "./load-documents.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { to: { type: "string", default: "http://127.0.0.1:8790" }, "dry-run": { type: "boolean", default: false }, all: { type: "boolean", default: false } } });
if (positionals.length !== 1) { console.error("usage: npm run ingest -- <folder of PDFs> [--dry-run] [--all] [--to <address>]"); process.exit(2); }
const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(values.to).hostname);
const key = process.env.HARNESS_KEY ?? (local ? "dev-harness-key" : ""); // the local copy's key is no secret: it is written in package.json
try {
  if (!key) throw new Error("set HARNESS_KEY to that copy's key first");
  await loadFolder({ from: positionals[0]!, to: values.to, key, dryRun: values["dry-run"], all: values.all });
} catch (e) { console.error(`ingest: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); }
