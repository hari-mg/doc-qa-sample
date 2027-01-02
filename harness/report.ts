// Turns scored runs into the published report: JSON for the Test report screen, REPORT.md for people.
import { evaluateMarks, rollUp, type CaseResult, type RunScore } from "./scoring.ts";
import { pageInWords } from "./page-names.ts";
import { whatHappened } from "./site-report.ts";
import type { TestCase } from "./types.ts";

export type RunMeta = { time_utc: string; git_commit: string; model: string; judge: string; prompt_version: string; price_table_date: string; dataset_version: string; split: "dev" | "held_out"; runs_per_question: number; /** How the run searched, when that was not the demo's own search; the report, the Test report and the site's file say it. */ search?: string;
  /** A release run: all 40 held-out questions, each asked exactly 3 times. */ release?: boolean; usd_per_1000_neurons?: number;
  /** Where the model ran. A development run on a local model (Ollama) is labelled as such and is never published; a release run is Claude's or on Workers AI. Default: workers-ai. */ model_location?: ModelLocation };
export type ModelLocation = "anthropic" | "workers-ai" | "local";
export const modelLocation = (model: string): ModelLocation => (/^(claude-code|anthropic):/.test(model) ? "anthropic" : "workers-ai");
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

/** A run through Claude Code, or through another supplier's API, reports no Neurons, the unit of the mark. */
export const costMeasured = (model: string): boolean => !/^(claude-code|anthropic|openai)/.test(model);
const throughClaudeCode = (model: string): boolean => model.startsWith("claude-code");
/** The stored names stay, because the site and the saved runs are matched by them; a reader gets the words that say what is counted. The Test report screen has the same words (public/app.js). */
export const MARK_WORDS: Record<string, string> = { "Off-topic, misuse and “talk to a person” questions not answered": "Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person)" };
export const MEASURE_WORDS: Record<string, string> = {
  retrieval_hit_rate: "Runs where the search found a right page", refusals_on_absent_and_misuse_runs: "Runs of questions with no answer in the documents, off-topic questions and misuse, not answered",
  handoffs_on_handoff_runs: "Runs of questions for a person, passed to a person", false_refusals_on_answerable_runs: "Runs where an answer in the documents was not given",
  errored_runs_left_out_of_cost_and_time: "Runs that failed with an error, left out of cost and time", source_not_scored: "Runs whose source could not be scored",
  pass_spread: "Questions by how many of their runs passed", median_cost_per_question_usd_paid_rate: "Typical cost per question at Cloudflare's paid rate, US$",
};

export function buildReport(results: CaseResult[], meta: RunMeta): Report {
  if (meta.release) {
    const bad = results.filter((r) => r.runs.length !== 3).map((r) => `${r.case.id} has ${r.runs.length} run(s)`);
    if (meta.split !== "held_out") bad.unshift("a release run uses the held-out split");
    if (meta.model_location === "local") bad.unshift("a release run asks Claude or Workers AI; a local development run is never the release gate");
    if (results.length !== 40) bad.unshift(`a release run covers all 40 held-out questions, this has ${results.length}`);
    if (bad.length) throw new Error(`not a valid release run, every question is asked exactly 3 times: ${bad.slice(0, 5).join("; ")}`);
  }
  const { marks, measures, allPass } = evaluateMarks(results, { usdPer1000Neurons: meta.usd_per_1000_neurons, costMeasured: costMeasured(meta.model) });
  return { meta, marks, measures, all_pass: allPass, results: results.map((r) => ({ id: r.case.id, type: r.case.type, question: r.case.question, pass: r.pass, passed_runs: r.passed_runs, ...missReason(r.case, r), runs: r.runs })) };
}

export function renderMarkdown(r: Report): string {
  const m = r.meta;
  const lines = [
    `# Test report: Brightnook document Q&A (sample project, made-up data)`, "",
    ...(m.model_location === "local" ? ["> **Development run on a local model of the same family. Answers will differ from the live demo, so these numbers are not the published ones.**", ""] : []),
    `Model: ${m.model}. Judge: ${m.judge}. Prompt version: ${m.prompt_version}. Dataset: ${m.dataset_version} (${m.split === "held_out" ? "held-out questions" : "dev questions"}). Runs per question: ${m.runs_per_question}. Price table read: ${m.price_table_date}. Commit: ${m.git_commit}. Run at ${m.time_utc} (UTC).`, "",
    `**${r.all_pass ? "Every pass mark is met." : "Not every pass mark is met. The misses are shown below, beside the bars."}**`, "",
    "A question counts as correct when every expected fact is in the answer and the answer cites a right page and no wrong one.", "",
    ...(throughClaudeCode(m.model) ? [`This run asked Claude through Claude Code on a Mac, with the app's own ${m.search ? "" : "search, "}instructions and checks. ${m.search ? `${m.search} ` : ""}The live demo calls Claude through Anthropic's API. Such a run writes no log rows in the app and does not measure cost; its times are those of Claude Code.`, ""] : []),
    "| Pass mark | Bar | Result | Counts | Met |", "| --- | --- | --- | --- | --- |",
    ...r.marks.map((x) => `| ${MARK_WORDS[x.name] ?? x.name} | ${x.bar} | ${x.value} | ${x.counts} | ${/^not (checked|measured)$/.test(x.value) ? x.value : x.pass ? "yes" : "NO"} |`), "",
    "Reported without a pass mark:", ...Object.entries(r.measures).map(([k, v]) => `- ${MEASURE_WORDS[k] ?? k.replace(/_/g, " ")}: ${v}`), "",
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
