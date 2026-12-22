// Turns scored runs into the published report: JSON for the Test report screen, REPORT.md for people (SPEC 7.4).
import { evaluateMarks, rollUp, type CaseResult, type RunScore } from "./scoring.ts";
import { pageInWords } from "./page-names.ts";
import { whatHappened } from "./site-report.ts";
import type { TestCase } from "./types.ts";

export type RunMeta = { time_utc: string; git_commit: string; model: string; judge: string; prompt_version: string; price_table_date: string; dataset_version: string; split: "dev" | "held_out"; runs_per_question: number;
  /** A release run: all 40 held-out questions, each asked exactly 3 times (SPEC 7.3). */ release?: boolean; usd_per_1000_neurons?: number;
  /** Where the model ran. A development run on a local model (Ollama) is labelled as such and is never published; a release run must be on Workers AI (SPEC 7.4). Default: workers-ai. */ model_location?: "workers-ai" | "local" };
export type Report = { meta: RunMeta; marks: ReturnType<typeof evaluateMarks>["marks"]; measures: Record<string, string>; all_pass: boolean; results: { id: string; type: string; question: string; pass: boolean; passed_runs: number;
  /** Missed questions only: what went wrong in the first run that failed, in a sentence for the Test report screen. */ what_happened?: string; runs: RunScore[] }[] };

/** The reason a missed question failed, from its first failing run; nothing for a question that passed. */
export function missReason(c: TestCase, r: { pass: boolean; runs: RunScore[] }): { what_happened?: string } {
  const run = r.runs.find((x) => !x.pass);
  if (r.pass || !run) return {};
  const cited = [...new Set(run.cited ?? [])];
  return { what_happened: whatHappened(c.type, run, { wrong: cited.filter((p) => !c.allowed_pages.includes(p)).map(pageInWords), right: cited.some((p) => c.gold_pages.includes(p)) }) };
}

/** Reads promptfoo's results JSON: each row's output holds {score}; rows are grouped by question id (repeats become runs). */
export function resultsFromPromptfoo(json: { results: { results: { vars: { case: string }; response?: { output?: string }; error?: string }[] } }, cases: TestCase[]): CaseResult[] {
  const byId = new Map<string, RunScore[]>();
  for (const row of json.results.results) {
    const c = JSON.parse(row.vars.case) as TestCase;
    let score: RunScore;
    try { score = (JSON.parse(row.response?.output ?? "") as { score: RunScore }).score; }
    catch { score = { case_id: c.id, correct_answer: null, missing_facts: [], correct_source: null, correct_status: false, retrieval_hit: null, unverified_shown: 0, log_complete: false, neurons: 0, latency_ms: 0, pass: false, error: row.error ?? "no score in the output" }; }
    if (score.paused) continue; // the target ran out of Neurons: this run did not happen; the run resumes later
    byId.set(c.id, [...(byId.get(c.id) ?? []), score]);
  }
  return cases.filter((c) => byId.has(c.id)).map((c) => rollUp(c, byId.get(c.id)!));
}

export function buildReport(results: CaseResult[], meta: RunMeta): Report {
  if (meta.release) {
    const bad = results.filter((r) => r.runs.length !== 3).map((r) => `${r.case.id} has ${r.runs.length} run(s)`);
    if (meta.split !== "held_out") bad.unshift("a release run uses the held-out split");
    if (meta.model_location === "local") bad.unshift("a release run is live on Workers AI; a local development run is never the release gate");
    if (results.length !== 40) bad.unshift(`a release run covers all 40 held-out questions, this has ${results.length}`);
    if (bad.length) throw new Error(`not a valid release run (SPEC 7.3: every question exactly 3 times): ${bad.slice(0, 5).join("; ")}`);
  }
  const { marks, measures, allPass } = evaluateMarks(results, { usdPer1000Neurons: meta.usd_per_1000_neurons });
  return { meta, marks, measures, all_pass: allPass, results: results.map((r) => ({ id: r.case.id, type: r.case.type, question: r.case.question, pass: r.pass, passed_runs: r.passed_runs, ...missReason(r.case, r), runs: r.runs })) };
}

export function renderMarkdown(r: Report): string {
  const m = r.meta;
  const lines = [
    `# Test report: Brightnook document Q&A (sample project, made-up data)`, "",
    ...(m.model_location === "local" ? ["> **Development run on a local model of the same family. Answers will differ from the live demo, so these numbers are not the published ones.**", ""] : []),
    `Model: ${m.model}. Judge: ${m.judge}. Prompt version: ${m.prompt_version}. Dataset: ${m.dataset_version} (${m.split === "held_out" ? "held-out questions" : "dev questions"}). Runs per question: ${m.runs_per_question}. Price table read: ${m.price_table_date}. Commit: ${m.git_commit}. Run at ${m.time_utc} (UTC).`, "",
    `**${r.all_pass ? "Every pass mark is met." : "Not every pass mark is met. The misses are shown below, beside the bars."}**`, "",
    "| Pass mark | Bar | Result | Counts | Met |", "| --- | --- | --- | --- | --- |",
    ...r.marks.map((x) => `| ${x.name} | ${x.bar} | ${x.value} | ${x.counts} | ${x.pass ? "yes" : "NO"} |`), "",
    "Reported without a pass mark:", ...Object.entries(r.measures).map(([k, v]) => `- ${k.replace(/_/g, " ")}: ${v}`), "",
    "## Questions that did not pass", "",
  ];
  const failed = r.results.filter((x) => !x.pass);
  if (failed.length === 0) lines.push("None.");
  for (const f of failed) {
    const run = f.runs.find((x) => !x.pass) ?? f.runs[0]!;
    lines.push(`- ${f.id} (${f.type}), passed ${f.passed_runs} of ${f.runs.length} runs: "${f.question}" ${run.error ? `Error: ${run.error}` : `Answer ${run.correct_answer}, source ${run.correct_source}, status ${run.correct_status}${run.missing_facts.length ? `, missing ${run.missing_facts.join(" | ")}` : ""}.`}`);
  }
  lines.push("", `## What broke and what we changed`, "", `See docs/what-broke.md.`, "");
  return lines.join("\n");
}
