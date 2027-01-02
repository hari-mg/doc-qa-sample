// Usage: node scripts/export-site-report.ts --working <results.json> [--demo <results.json>] [--out docs/release/release-report.json]
// Writes the published release report as data for the site page (hariharanmohan.com/samples/doc-qa/): run date, model and commit,
// the pass marks, and each miss with the step it failed at and the models that missed it. The inputs are make-report.ts's
// results.json for a release run. The site imports the output file; it never edits this repo. Commit the output with the release.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Report } from "../harness/report.ts";
import { buildSiteReport, measuredApart, SITE_REPORT_PATH } from "../harness/site-report.ts";

const val = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const read = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Report;
const working = val("--working"), demo = val("--demo"), out = val("--out") ?? SITE_REPORT_PATH;
if (!working) { console.error("usage: export-site-report.ts --working <results.json> [--demo <results.json>] [--out file]"); process.exit(2); }
try {
  const run = read(working);
  // Without a demo run beside it, the report carries the model's cost and speed as measured apart (config/running-cost.json).
  const cost = JSON.parse(readFileSync("config/running-cost.json", "utf8")), misses_in_short = JSON.parse(readFileSync("config/misses-in-short.json", "utf8"));
  const s = buildSiteReport([{ role: "working", report: run }, ...(demo ? [{ role: "demo" as const, report: read(demo) }] : [])], demo ? undefined : measuredApart(run.meta.model, cost), { rows_taken_out: cost.rows_taken_out, misses_in_short });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(s, null, 1) + "\n");
  console.log(`${out}: ${s.runs.length} run(s), ${s.misses.length} missed question(s)`);
} catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); }
