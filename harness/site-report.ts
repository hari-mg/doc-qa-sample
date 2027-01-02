// The published release report as data for the site page (D-63, agreed with the site's own build 2026-12-16): run date, model and commit,
// and each miss as data (question, what happened, which step, which models). The site imports the JSON this makes; it never edits this repo.
import { isAnswerable } from "./dataset.ts";
import { MARK_WORDS, type ModelLocation, modelLocation, type Report } from "./report.ts";
import type { RunScore } from "./scoring.ts";
import type { CaseType } from "./types.ts";

/** /2 since 2 January 2027 (the shape is agreed with the site's own build): three marks, and the line under the table holds what the rows on cost, speed and log entries said. */
export const SITE_REPORT_SCHEMA = "doc-qa-site-report/2";
/** The marks whose rows were taken out (the same as TAKEN_OUT in public/app.js); a run's own results.json keeps all seven. */
const TAKEN_OUT = /log entry|cost per question|answer time|answers arrive/;
/** Where the exporter writes by default: the path the site's adapter reads (sample 2 commits its report at the same path). */
export const SITE_REPORT_PATH = "docs/release/release-report.json";
export type MissStep = "model call" | "retrieval" | "answer" | "citation";
type Role = "working" | "demo";
export type SiteRun = { role: Role; model: string; model_location: ModelLocation; run_date: string; commit: string; prompt_version: string; dataset_version: string; runs_per_question: number; /** One sentence, only for a run that did not search as the demo does. */ search?: string; /** Over all seven marks of the run. */ all_pass: boolean; /** `name` is the stored one, `label` the words a reader gets. */ marks: (Report["marks"][number] & { label: string })[]; /** One sentence for each mark that was missed, only for the run it was written for. */ misses_in_short?: MissesInShort; measures: Report["measures"] };
export type MissesInShort = { answered: string; left_unanswered: string };
export type SiteMiss = { id: string; type: string; question: string; models: { role: Role; model: string; passed_runs: number; runs: number; step: MissStep; what_happened: string; answer: string; cited: string[] }[] };
/** Cost and speed measured on other questions (`how` says in which way): a run through Claude Code shows neither (agreed with the site's own build, 2026-12-31). */
export type MeasuredApart = { model: string; prompt_version: string; questions: number; answers: number; date: string; how: string; usd_per_1000_questions: number; seconds_typical: number; seconds_19_of_20: number; log_entries: LogEntries };
type LogEntries = { complete: number; of: number; date: string; commit: string };
/** The same in the exported file, with the pass marks that were missed and the line under the Test report's table, word for word. */
export type MeasuredApartInReport = MeasuredApart & { aims: { usd_per_1000_questions: number; seconds_typical: number; seconds_19_of_20: number }; note: string };
export type SiteReport = { schema: string; sample: "doc-qa"; made_up_data: true; /** The day the rows on cost, speed and log entries went. */ rows_taken_out: string; measured_apart?: MeasuredApartInReport; runs: SiteRun[]; misses: SiteMiss[] };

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

type RunningCost = { measured: string; rows_taken_out: string; log_entries: LogEntries; models: Record<string, { questions?: number; /** More than the questions when some were asked again; the cost is spread over these. */ answers?: number; usd?: number; seconds_typical?: number; seconds_19_of_20?: number; prompt_version?: string; how_short?: string }> };
/** The figures of config/running-cost.json for this model, when it was measured that way. */
export function measuredApart(model: string, cost: RunningCost): MeasuredApart | undefined {
  const m = cost.models[model];
  if (!m?.questions || !m.usd || !m.seconds_typical || !m.seconds_19_of_20 || !m.prompt_version || !m.how_short) return undefined;
  return { model, prompt_version: m.prompt_version, questions: m.questions, answers: m.answers ?? m.questions, date: cost.measured, how: m.how_short, usd_per_1000_questions: (1000 * m.usd) / (m.answers ?? m.questions), seconds_typical: m.seconds_typical, seconds_19_of_20: m.seconds_19_of_20, log_entries: cost.log_entries };
}

const day = (iso: string): string => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
/** The line under the pass marks, as public/app.js writes it (e2e/report.spec.ts compares the two). It says that the marks were missed, so it refuses figures that met one. */
function withNote(a: MeasuredApart, report: Report, takenOut: string): MeasuredApartInReport {
  const bar = (name: RegExp): number => parseFloat(report.marks.find((m) => name.test(m.name))!.bar);
  const aims = { usd_per_1000_questions: bar(/cost per question/) * (report.meta.usd_per_1000_neurons ?? 0.011), seconds_typical: bar(/answer time/), seconds_19_of_20: bar(/answers arrive/) };
  for (const k of ["usd_per_1000_questions", "seconds_typical", "seconds_19_of_20"] as const) if (a[k] <= aims[k]) throw new Error(`${k} is ${a[k]} and met its mark of ${aims[k]}: the line under the table says that it was missed`);
  if (a.answers !== a.questions) throw new Error("some questions were asked more than once: the line under the table counts questions");
  aims.usd_per_1000_questions = Number(aims.usd_per_1000_questions.toFixed(2));
  const note = `Claude takes ${a.seconds_typical.toFixed(1)} seconds for a typical answer and ${a.seconds_19_of_20.toFixed(1)} seconds or less for 19 of 20, without the search. 1,000 questions cost about US$${a.usd_per_1000_questions.toFixed(0)}. Measured on ${a.questions} other questions on ${day(a.date)}. These missed their pass marks (${aims.seconds_typical} seconds, ${aims.seconds_19_of_20} seconds, US$${aims.usd_per_1000_questions.toFixed(2)}), and the rows were taken out ${takenOut === a.date ? "that day" : `on ${day(takenOut)}`}. So was the row on log entries: ${a.log_entries.complete} of ${a.log_entries.of} were complete on ${day(a.log_entries.date)}, on the version before this one.`;
  return { ...a, aims, note };
}

export function buildSiteReport(inputs: { role: Role; report: Report }[], apart?: MeasuredApart, words: { rows_taken_out: string; misses_in_short?: Record<string, MissesInShort | string> } = { rows_taken_out: "2027-01-02" }): SiteReport {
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
    role, model: r.meta.model, model_location: r.meta.model_location ?? modelLocation(r.meta.model), run_date: r.meta.time_utc, commit: r.meta.git_commit, prompt_version: r.meta.prompt_version,
    dataset_version: r.meta.dataset_version, runs_per_question: r.meta.runs_per_question, ...(r.meta.search ? { search: r.meta.search } : {}), all_pass: r.all_pass, marks: r.marks.filter((m) => !TAKEN_OUT.test(m.name)).map((m) => ({ ...m, label: MARK_WORDS[m.name] ?? m.name })),
    ...(typeof words.misses_in_short?.[r.meta.git_commit] === "object" ? { misses_in_short: words.misses_in_short[r.meta.git_commit] as MissesInShort } : {}), measures: r.measures,
  }));
  const byId = new Map<string, SiteMiss>();
  for (const { role, report: r } of inputs) for (const q of r.results.filter((x) => !x.pass)) {
    const run = q.runs.find((x) => !x.pass) ?? q.runs[0]!;
    const miss = byId.get(q.id) ?? { id: q.id, type: q.type, question: q.question, models: [] };
    miss.models.push({ role, model: r.meta.model, passed_runs: q.passed_runs, runs: q.runs.length, step: missStep(run), what_happened: q.what_happened ?? whatHappened(q.type, run), answer: run.answer ?? "", cited: (run.cited ?? []).map(String) });
    byId.set(q.id, miss);
  }
  return { schema: SITE_REPORT_SCHEMA, sample: "doc-qa", made_up_data: true, rows_taken_out: words.rows_taken_out, ...(apart ? { measured_apart: withNote(apart, working[0]!.report, words.rows_taken_out) } : {}), runs, misses: [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}
