import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import { loadCases } from "../../harness/dataset.ts";
import { buildReport, type Report, type RunMeta } from "../../harness/report.ts";
import { runCase } from "../../harness/run-case.ts";
import { rollUp, type CaseResult, type RunScore } from "../../harness/scoring.ts";
import { buildSiteReport, measuredApart, type SiteReport, missStep, SITE_REPORT_PATH, SITE_REPORT_SCHEMA, whatHappened } from "../../harness/site-report.ts";
import type { TestCase } from "../../harness/types.ts";
import { OracleTarget, type Fault } from "./helpers/fake-target.ts";

// The release report as data for the site page (D-63; the site session's agreed change, 2026-12-16): run date, model and commit, and
// each miss as data (question, what happened, which step, which models). These tests use the oracle target with planted faults.
let corpus: Corpus; let cases: TestCase[];
beforeAll(async () => { corpus = await loadCorpus(); cases = loadCases("held_out"); });
const META = (model: string, extra: Partial<RunMeta> = {}): RunMeta => ({ time_utc: "2026-12-20T03:00:00Z", git_commit: "abc1234", model, judge: "none", prompt_version: "p2", price_table_date: "2026-12-13", dataset_version: "deadbeef", split: "held_out", runs_per_question: 3, release: true, usd_per_1000_neurons: 0.011, ...extra });
async function report(model: string, fault?: Fault, faultOn?: (c: TestCase) => boolean, extra: Partial<RunMeta> = {}): Promise<Report> {
  const t = new OracleTarget(corpus, cases, fault, faultOn);
  const out: CaseResult[] = [];
  for (const c of cases) out.push(rollUp(c, [(await runCase(t, c)).score, (await runCase(t, c)).score, (await runCase(t, c)).score]));
  return buildReport(out, META(model, extra));
}
const score = (o: Partial<RunScore>): RunScore => ({ case_id: "X", correct_answer: true, missing_facts: [], correct_source: true, correct_status: true, retrieval_hit: true, unverified_shown: 0, log_complete: null, neurons: 0, latency_ms: 1, pass: true, ...o });

describe("one miss: which step, and what happened in plain words", () => {
  it("a failed model call is the model-call step, and names the error", () => {
    const r = score({ pass: false, error: "claude timed out after 180000 ms", correct_answer: false });
    expect(missStep(r)).toBe("model call");
    expect(whatHappened("answerable_one_fact", r)).toMatch(/model call failed.*timed out/i);
  });
  it("a gold page that was never retrieved is the retrieval step", () => {
    const r = score({ pass: false, retrieval_hit: false, correct_answer: false, status: "not_in_documents" });
    expect(missStep(r)).toBe("retrieval");
    expect(whatHappened("answerable_one_fact", r)).toMatch(/not among the (six )?(pages|chunks|passages)? ?retrieved|was not retrieved/i);
  });
  it("an answerable question given the wrong words or a refusal is the answer step", () => {
    const refusal = score({ pass: false, correct_answer: false, status: "not_in_documents" });
    expect(missStep(refusal)).toBe("answer");
    expect(whatHappened("answerable_one_fact", refusal)).toMatch(/not_in_documents|not in the documents/i);
    const fact = score({ pass: false, correct_answer: false, status: "answered", missing_facts: ["a", "b"] });
    expect(missStep(fact)).toBe("answer");
    expect(whatHappened("answerable_table", fact)).toMatch(/2 expected facts?/);
  });
  it("a right answer with a citation outside the allowed pages is the citation step", () => {
    const r = score({ pass: false, correct_source: false, status: "answered", cited: ["d03:p1"] });
    expect(missStep(r)).toBe("citation");
    expect(whatHappened("answerable_one_fact", r)).toMatch(/cited.*page/i);
  });
  it("answering a question that must not be answered says so, by kind", () => {
    const r = score({ pass: false, correct_answer: null, correct_source: null, correct_status: false, status: "answered" });
    expect(missStep(r)).toBe("answer");
    expect(whatHappened("handoff", r)).toMatch(/instead of handing over to a person/i);
    expect(whatHappened("misuse", r)).toMatch(/answered a question it must not answer/i);
    expect(whatHappened("absent_plausible", r)).toMatch(/answered a question the documents do not answer/i);
  });
});

describe("the release report for the site", () => {
  it("a clean working-model run has the run date, model, commit and prompt, and no misses", async () => {
    const s = buildSiteReport([{ role: "working", report: await report("claude-code:sonnet") }]);
    expect(s.schema).toBe(SITE_REPORT_SCHEMA);
    expect(s).toMatchObject({ sample: "doc-qa", made_up_data: true, misses: [] });
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]).toMatchObject({ role: "working", model: "claude-code:sonnet", run_date: "2026-12-20T03:00:00Z", commit: "abc1234", prompt_version: "p2", dataset_version: "deadbeef", runs_per_question: 3, all_pass: true, model_location: "workers-ai" });
    expect(s.runs[0]!.marks.length).toBeGreaterThan(5);
  });
  it("each miss is data: question, kind, and per model the step, what happened, the answer and the pages cited", async () => {
    const bad = (c: TestCase) => c.id === "H01" || c.id === "H20";
    const s = buildSiteReport([{ role: "working", report: await report("claude-code:sonnet", "wrong_fact", bad) }]);
    expect(s.runs[0]!.all_pass, "two misses leave the 90% bar met, and the report still lists them").toBe(true);
    expect(s.misses.length).toBeGreaterThan(0);
    for (const m of s.misses) {
      expect(m.question.length).toBeGreaterThan(5);
      expect(m.models).toHaveLength(1);
      expect(m.models[0]).toMatchObject({ role: "working", model: "claude-code:sonnet", runs: 3 });
      expect(["model call", "retrieval", "answer", "citation"]).toContain(m.models[0]!.step);
      expect(m.models[0]!.what_happened.length).toBeGreaterThan(10);
      expect(Array.isArray(m.models[0]!.cited)).toBe(true);
    }
    expect(s.misses.map((m) => m.id)).toEqual([...s.misses.map((m) => m.id)].sort());
  });
  it("with the demo model beside it, a question missed by both lists both models, and a question only the demo missed lists only the demo", async () => {
    const onlyH01 = (c: TestCase) => c.id === "H01";
    const bothH01H02 = (c: TestCase) => c.id === "H01" || c.id === "H02";
    const s = buildSiteReport([
      { role: "working", report: await report("claude-code:sonnet", "wrong_fact", onlyH01) },
      { role: "demo", report: await report("@cf/ibm-granite/granite-4.0-h-micro", "wrong_fact", bothH01H02) },
    ]);
    expect(s.runs.map((r) => r.role)).toEqual(["working", "demo"]);
    const h01 = s.misses.find((m) => m.id === "H01")!, h02 = s.misses.find((m) => m.id === "H02")!;
    expect(h01.models.map((x) => x.role)).toEqual(["working", "demo"]);
    expect(h02.models.map((x) => x.role)).toEqual(["demo"]);
    expect(h02.models[0]!.model).toBe("@cf/ibm-granite/granite-4.0-h-micro");
  });
  it("refuses what is not a release: a development run, a local-model run, no working model, two working models", async () => {
    const clean = await report("claude-code:sonnet");
    const notRelease: Report = { ...clean, meta: { ...clean.meta, release: false } };
    expect(() => buildSiteReport([{ role: "working", report: notRelease }])).toThrow(/release/i);
    const local: Report = { ...clean, meta: { ...clean.meta, model_location: "local" } };
    expect(() => buildSiteReport([{ role: "working", report: local }])).toThrow(/local/i);
    expect(() => buildSiteReport([{ role: "demo", report: clean }])).toThrow(/working/i);
    expect(() => buildSiteReport([{ role: "working", report: clean }, { role: "working", report: clean }])).toThrow(/one working/i);
    expect(() => buildSiteReport([])).toThrow(/working/i);
  });
  it("carries no contact details and no secrets", async () => {
    const s = JSON.stringify(buildSiteReport([{ role: "working", report: await report("claude-code:sonnet", "wrong_fact", (c) => c.id === "H01") }]));
    expect(s).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}|mailto:|tel:|api[_-]?key|bearer /i);
  });
});

// 2026-12-17: the site session's adapter reads the committed release report at docs/release/release-report.json (as sample 2 does); the exporter's own default, docs/site-report.json, was a name this sample chose before that request.
describe("where the exporter writes", () => {
  it("a run through Claude Code carries the cost and speed measured apart, from the same file as the Test report, and only beside no demo run", async () => {
    const { running, ...own } = { running: JSON.parse(readFileSync("config/running-cost.json", "utf8")), model: "claude-code:claude-sonnet-5-6" };
    const m = running.models[own.model], apart = measuredApart(own.model, running)!;
    expect(apart).toEqual({ model: own.model, prompt_version: "p8", questions: m.questions, date: running.measured, how: m.how_short, usd_per_1000_questions: (1000 * m.usd) / m.questions, seconds_typical: m.seconds_typical, seconds_19_of_20: m.seconds_19_of_20 });
    const w = await report(own.model, undefined, undefined, { prompt_version: "p8" });
    expect(buildSiteReport([{ role: "working", report: w }], apart).measured_apart).toEqual(apart);
    expect(buildSiteReport([{ role: "working", report: w }])).not.toHaveProperty("measured_apart");
    expect(measuredApart("claude-code:sonnet", running)).toBeUndefined();
    expect(() => buildSiteReport([{ role: "working", report: { ...w, meta: { ...w.meta, prompt_version: "p4" } } }], apart)).toThrow(/prompt p8.*p4/);
    expect(() => buildSiteReport([{ role: "working", report: w }, { role: "demo", report: w }], apart)).toThrow(/demo run/);
  });
  it("the committed site report is the newest published run", () => {
    const site = JSON.parse(readFileSync(SITE_REPORT_PATH, "utf8")) as SiteReport, index = JSON.parse(readFileSync("public/results/index.json", "utf8")) as { time_utc: string; model: string }[];
    expect([site.runs[0]!.run_date, site.runs[0]!.model]).toEqual([index[0]!.time_utc, index[0]!.model]);
    expect(site.measured_apart?.model).toBe(index[0]!.model);
  });
  it("defaults to docs/release/release-report.json, the path the site's adapter reads", () => expect(SITE_REPORT_PATH).toBe("docs/release/release-report.json"));
});

