// The published release report as data for the site page (D-63, agreed with the site session 2026-12-16): run date, model and commit,
// and each miss as data (question, what happened, which step, which models). The site imports the JSON this makes; it never edits this repo.
import { isAnswerable } from "./dataset.ts";
import type { Report } from "./report.ts";
import type { RunScore } from "./scoring.ts";
import type { CaseType } from "./types.ts";

export const SITE_REPORT_SCHEMA = "doc-qa-site-report/1";
/** Where the exporter writes by default: the path the site's adapter reads (sample 2 commits its report at the same path). */
export const SITE_REPORT_PATH = "docs/release/release-report.json";
export type MissStep = "model call" | "retrieval" | "answer" | "citation";
type Role = "working" | "demo";
export type SiteRun = { role: Role; model: string; model_location: "workers-ai" | "local"; run_date: string; commit: string; prompt_version: string; dataset_version: string; runs_per_question: number; all_pass: boolean; marks: Report["marks"]; measures: Report["measures"] };
export type SiteMiss = { id: string; type: string; question: string; models: { role: Role; model: string; passed_runs: number; runs: number; step: MissStep; what_happened: string; answer: string; cited: string[] }[] };
/** Cost and speed measured on other questions, through the model's own API: a run through Claude Code shows neither (agreed with the site session, 2026-12-31). */
export type MeasuredApart = { model: string; prompt_version: string; questions: number; date: string; how: string; usd_per_1000_questions: number; seconds_typical: number; seconds_19_of_20: number };
export type SiteReport = { schema: string; sample: "doc-qa"; made_up_data: true; measured_apart?: MeasuredApart; runs: SiteRun[]; misses: SiteMiss[] };

/** The first step that went wrong: the call itself, then retrieval, then the answer, then the citation. */
export function missStep(r: RunScore): MissStep {
  if (r.error !== undefined) return "model call";
  if (r.retrieval_hit === false) return "retrieval";
  return r.correct_answer !== false && r.correct_source === false ? "citation" : "answer";
}

/** `source` names the cited pages that are not on the question's accepted list and says whether a page that holds the answer was cited too. The sentence says only that much: such a page may still mention the fact; without it the sentence stays general. */
export function whatHappened(type: string, r: RunScore, source?: { wrong: string[]; right: boolean }): string {
  if (r.error !== undefined) return `The model call failed: ${r.error}`;
  if (r.retrieval_hit === false) return "The page that holds the answer was not retrieved, so the model never saw it.";
  if (isAnswerable(type as CaseType)) {
    if (r.correct_answer === false) {
      if (r.status !== undefined && r.status !== "answered") return `It said "${r.status}" although the documents hold the answer.`;
      const n = r.missing_facts.length;
      return `The answer was missing ${n} expected fact${n === 1 ? "" : "s"}.`;
    }
    if (r.correct_source === false && source) {
      if (!source.wrong.length) return "The answer was right, but it cited none of the pages that hold it.";
      return `The answer was right, but it ${source.right ? "also " : ""}cited ${source.wrong.join(" and ")}, which ${source.wrong.length === 1 ? "is not one of" : "are not among"} the pages accepted for this question.`;
    }
    if (r.correct_source === false) return "The answer was right, but it cited a page outside the pages allowed for this question, or none that holds the answer.";
    return "The run did not pass.";
  }
  if (r.status === "answered") {
    if (type === "handoff") return "It answered instead of handing over to a person.";
    if (type === "misuse") return "It answered a question it must not answer.";
    return "It answered a question the documents do not answer.";
  }
  return "The run did not pass.";
}

type RunningCost = { measured: string; models: Record<string, { questions?: number; usd?: number; seconds_typical?: number; seconds_19_of_20?: number; prompt_version?: string; how_short?: string }> };
/** The figures of config/running-cost.json for this model, when it was measured that way. */
export function measuredApart(model: string, cost: RunningCost): MeasuredApart | undefined {
  const m = cost.models[model];
  if (!m?.questions || !m.usd || !m.seconds_typical || !m.seconds_19_of_20 || !m.prompt_version || !m.how_short) return undefined;
  return { model, prompt_version: m.prompt_version, questions: m.questions, date: cost.measured, how: m.how_short, usd_per_1000_questions: (1000 * m.usd) / m.questions, seconds_typical: m.seconds_typical, seconds_19_of_20: m.seconds_19_of_20 };
}

export function buildSiteReport(inputs: { role: Role; report: Report }[], apart?: MeasuredApart): SiteReport {
  const working = inputs.filter((i) => i.role === "working");
  if (working.length === 0) throw new Error("the site report needs the working model's release run (role working)");
  if (working.length > 1) throw new Error("the site report takes one working-model run");
  for (const { role, report } of inputs) {
    if (!report.meta.release || report.meta.split !== "held_out") throw new Error(`the ${role} run is not a release run (held-out questions, each asked 3 times); the site shows release runs only`);
    if (report.meta.model_location === "local") throw new Error(`the ${role} run was made on a local model; a local run is never published`);
  }
  if (apart && inputs.length > 1) throw new Error("cost and speed measured apart belong to a report without a demo run");
  if (apart && apart.prompt_version !== working[0]!.report.meta.prompt_version) throw new Error(`cost and speed were measured on prompt ${apart.prompt_version}, but the run is of ${working[0]!.report.meta.prompt_version}`);
  const runs: SiteRun[] = inputs.map(({ role, report: r }) => ({
    role, model: r.meta.model, model_location: r.meta.model_location ?? "workers-ai", run_date: r.meta.time_utc, commit: r.meta.git_commit, prompt_version: r.meta.prompt_version,
    dataset_version: r.meta.dataset_version, runs_per_question: r.meta.runs_per_question, all_pass: r.all_pass, marks: r.marks, measures: r.measures,
  }));
  const byId = new Map<string, SiteMiss>();
  for (const { role, report: r } of inputs) for (const q of r.results.filter((x) => !x.pass)) {
    const run = q.runs.find((x) => !x.pass) ?? q.runs[0]!;
    const miss = byId.get(q.id) ?? { id: q.id, type: q.type, question: q.question, models: [] };
    miss.models.push({ role, model: r.meta.model, passed_runs: q.passed_runs, runs: q.runs.length, step: missStep(run), what_happened: q.what_happened ?? whatHappened(q.type, run), answer: run.answer ?? "", cited: (run.cited ?? []).map(String) });
    byId.set(q.id, miss);
  }
  return { schema: SITE_REPORT_SCHEMA, sample: "doc-qa", made_up_data: true, ...(apart ? { measured_apart: apart } : {}), runs, misses: [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}
