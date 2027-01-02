// Usage: node scripts/refresh-reports.ts
// Brings the saved and published reports up to the current report format from their own ledgers, without asking a model anything (2026-12-22):
// the marks' plain names, every answer whole (they were cut at 300 characters) and the reason for each miss. No figure may change: each run is scored
// (2026-12-31: a run through Claude Code said that a question cost 0.00000; it measures no cost, so it now says that, and a cost is compared only where one was measured.)
// again from its ledger's scores and compared with the saved report, and the script stops before writing anything if a value, count or result differs.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { answerText, evaluateMarks, rollUp } from "../harness/scoring.ts";
import { costMeasured, missReason, modelLocation, renderMarkdown, type Report } from "../harness/report.ts";
import type { Ledger } from "../harness/resume.ts";
import type { TestCase } from "../harness/types.ts";

const read = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const writes: [string, string][] = [];
const byTime = new Map<string, Report>();
for (const d of readdirSync("docs/release", { withFileTypes: true }).filter((x) => x.isDirectory())) {
  const dir = `docs/release/${d.name}`, old = read<Report>(`${dir}/results.json`), ledger = read<Ledger>(`${dir}/ledger.json`);
  const rows = new Map(ledger.rows.map((r) => [`${r.case_id}#${r.run}`, r]));
  const row = (id: string, i: number) => { const r = rows.get(`${id}#${i + 1}`); if (!r?.response) throw new Error(`${dir}: no saved answer for ${id}, run ${i + 1}`); return r; };
  const scored = evaluateMarks(old.results.map((q) => rollUp(JSON.parse(row(q.id, 0).case) as TestCase, q.runs.map((_, i) => row(q.id, i).score))), { usdPer1000Neurons: old.meta.usd_per_1000_neurons, costMeasured: costMeasured(old.meta.model) });
  const figures = (marks: Report["marks"]) => JSON.stringify(marks.filter((k) => k.name !== "Typical cost per question" || costMeasured(old.meta.model)).map(({ bar, value, counts, pass }) => ({ bar, value, counts, pass })));
  if (figures(scored.marks) !== figures(old.marks)) throw new Error(`${dir}: a figure would change; nothing was written`);
  const next: Report = {
    ...old, meta: { ...old.meta, model_location: modelLocation(old.meta.model) }, marks: scored.marks, measures: scored.measures,
    results: old.results.map((q) => {
      const runs = q.runs.map((run, i) => {
        const r = row(q.id, i), whole = answerText(r.response!).trim() || r.response!.message || "";
        if (!whole.startsWith(run.answer ?? "") || r.score.pass !== run.pass) throw new Error(`${dir}: ${q.id} run ${i + 1} is not the same run as its ledger row; nothing was written`);
        return { ...run, answer: whole };
      });
      const { id, type, question, pass, passed_runs } = q;
      return { id, type, question, pass, passed_runs, ...missReason(JSON.parse(row(q.id, 0).case) as TestCase, { pass, runs }), runs };
    }),
  };
  writes.push([`${dir}/results.json`, JSON.stringify(next, null, 1)], [`${dir}/REPORT.md`, renderMarkdown(next)]);
  byTime.set(next.meta.time_utc, next);
}
for (const f of readdirSync("public/results").filter((x) => x !== "index.json")) {
  const own = byTime.get(read<Report>(`public/results/${f}`).meta.time_utc);
  if (!own) throw new Error(`public/results/${f} has no saved run; nothing was written`);
  writes.push([`public/results/${f}`, JSON.stringify(own)]);
}
for (const [path, text] of writes) writeFileSync(path, text);
console.log(`${byTime.size} saved runs and ${writes.length - 2 * byTime.size} published files brought up to date; no figure changed`);
