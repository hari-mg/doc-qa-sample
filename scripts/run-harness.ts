// A harness run that remembers what it finished and resumes after a pause (SPEC 7.3, 9). For the release run:
//   TARGET_URL=<demo> HARNESS_KEY=... [TARGET_MODEL=claude-code CLAUDE_MODEL=sonnet] npm run harness:resume -- --release
// Run it again after a pause (the shared Neuron pool below its reserve, or Claude's plan limit); it asks only what is missing.
// When it says "complete", build the report: node scripts/make-report.ts results/raw/held_out-ledger.json <out-dir> --release --model <label>
// Usage: node scripts/run-harness.ts [--release] [--repeat n] [--ledger path] [--max-concurrency n] [--retry-errors] [--fresh]
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { loadCases } from "../harness/dataset.ts";
import { FileStore, runResumable } from "../harness/resume.ts";
import { targetFromEnv } from "../harness/target.ts";
import { PROMPT_VERSION } from "../src/answer.ts";

const has = (n: string) => process.argv.includes(n);
const val = (n: string, d: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1]! : d; };
const release = has("--release");
const split = release ? "held_out" : "dev";
const repeats = Number(val("--repeat", release ? "3" : "1"));
if (release && repeats !== 3) { console.error("a release run asks every question exactly 3 times (SPEC 7.3)"); process.exit(2); }
const model = process.env.TARGET_MODEL === "claude-code" ? `claude-code:${process.env.CLAUDE_MODEL ?? "sonnet"}` : (process.env.MODEL_LABEL ?? "demo");
const ledgerPath = val("--ledger", `results/raw/${split}-ledger.json`);
const dataset = createHash("sha1").update(readFileSync(release ? "cases/held-out.json" : "cases/dev.json")).digest("hex").slice(0, 8);
const meta = { split: split as "dev" | "held_out", runs_per_question: repeats, dataset_version: dataset, prompt_version: PROMPT_VERSION, model, git_commit: execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim() };

try {
  const r = await runResumable({ cases: loadCases(split), repeats, target: targetFromEnv(), store: new FileStore(ledgerPath), meta, concurrency: Number(val("--max-concurrency", "2")), retryErrors: has("--retry-errors"), fresh: has("--fresh") });
  console.log(`${r.status}: ${r.finished} of ${r.total} runs finished, ${r.left} left, ${r.asked} asked this time. Ledger: ${ledgerPath}`);
  if (r.status === "paused") { console.log(`Paused: ${r.reason}. Run the same command again later; finished runs are kept.`); process.exit(3); }
  console.log(`Next: node scripts/make-report.ts ${ledgerPath} <out-dir>${release ? " --release" : ""} --model ${model}`);
} catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); }
