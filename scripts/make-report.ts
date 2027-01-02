// Usage: node scripts/make-report.ts <promptfoo-results.json or run-harness ledger> <out-dir> [--release] [--local] [--model <id>] [--judge <name>] [--search <one sentence: how it searched, when not as the demo does>]
// Writes <out-dir>/results.json and REPORT.md from a promptfoo run.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { loadCases } from "../harness/dataset.ts";
import { buildReport, modelLocation, renderMarkdown, resultsFromPromptfoo } from "../harness/report.ts";
import { toPromptfooShape } from "../harness/resume.ts";
import { PROMPT_VERSION } from "../src/answer.ts";

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) { console.error("usage: make-report.ts <promptfoo-results.json> <out-dir> [--release] [--local] [--model id] [--judge name]"); process.exit(2); }
const flag = (n: string, d: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1]! : d; };
const release = process.argv.includes("--release");
const cases = loadCases(release ? "held_out" : "dev");
const raw = JSON.parse(readFileSync(input, "utf8"));
const pf = raw.rows ? toPromptfooShape(raw) : raw; // a ledger from scripts/run-harness.ts, or promptfoo's own results
const results = resultsFromPromptfoo(pf, cases);
const prices = JSON.parse(readFileSync("config/prices.json", "utf8")) as { date_read: string; usd_per_1000_neurons: number };
const dataset = createHash("sha1").update(readFileSync(release ? "cases/held-out.json" : "cases/dev.json")).digest("hex").slice(0, 8);
// A ledger knows which code it ran on and when it ended; the report can be made later, on another commit.
const ran = raw.rows ? { time: raw.rows.map((r: { at: string }) => r.at).sort().at(-1) as string, commit: raw.meta.git_commit as string } : undefined;
const report = buildReport(results, {
  time_utc: ran?.time ?? new Date().toISOString(), git_commit: ran?.commit ?? execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim(), model: flag("--model", "unknown"), judge: flag("--judge", "none (code decides every score)"),
  prompt_version: PROMPT_VERSION, price_table_date: prices.date_read, dataset_version: dataset, split: release ? "held_out" : "dev", runs_per_question: Math.max(...results.map((r) => r.runs.length)), release, ...(process.argv.includes("--search") ? { search: flag("--search", "") } : {}), usd_per_1000_neurons: prices.usd_per_1000_neurons, model_location: process.argv.includes("--local") ? "local" : modelLocation(flag("--model", "unknown")),
});
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/results.json`, JSON.stringify(report, null, 1));
writeFileSync(`${outDir}/REPORT.md`, renderMarkdown(report));
console.log(`${outDir}: ${report.all_pass ? "every pass mark met" : "NOT every pass mark met"}`);
