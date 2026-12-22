import { beforeAll, describe, expect, it } from "vitest";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import { loadCases } from "../../harness/dataset.ts";
import { buildReport, renderMarkdown, resultsFromPromptfoo, type RunMeta } from "../../harness/report.ts";
import { runCase } from "../../harness/run-case.ts";
import { rollUp, type CaseResult } from "../../harness/scoring.ts";
import type { TestCase } from "../../harness/types.ts";
import { OracleTarget, type Fault } from "./helpers/fake-target.ts";

let corpus: Corpus; let cases: TestCase[];
beforeAll(async () => { corpus = await loadCorpus(); cases = loadCases("held_out"); });
const META: RunMeta = { time_utc: "2026-12-14T00:00:00Z", git_commit: "abc1234", model: "oracle", judge: "none", prompt_version: "p0", price_table_date: "2026-12-13", dataset_version: "deadbeef", split: "held_out", runs_per_question: 3 };
async function results(fault?: Fault): Promise<CaseResult[]> {
  const t = new OracleTarget(corpus, cases, fault);
  const out: CaseResult[] = [];
  for (const c of cases) out.push(rollUp(c, [(await runCase(t, c)).score, (await runCase(t, c)).score, (await runCase(t, c)).score]));
  return out;
}

describe("report (SPEC 7.4: JSON and REPORT.md from the same run)", () => {
  it("a clean run says every pass mark is met and lists no failed question", async () => {
    const md = renderMarkdown(buildReport(await results(), META));
    expect(md).toContain("Every pass mark is met.");
    expect(md).toContain("None.");
  });
  it("a run with misses says so in plain words and lists each missed question with its reason", async () => {
    const r = buildReport(await results("wrong_fact"), META);
    const md = renderMarkdown(r);
    expect(md).toContain("Not every pass mark is met.");
    expect(md).toMatch(/\| NO \|/);
    expect(r.results.filter((x) => !x.pass).length).toBe(25);
    expect(md).toContain("missing");
  });
  it("shows the spread of passes over the three runs and always names model, dataset, prompt and price date", async () => {
    const md = renderMarkdown(buildReport(await results(), META));
    expect(md).toContain("3 of 3: 40");
    for (const s of ["Model: oracle", "Dataset: deadbeef", "Prompt version: p0", "Price table read: 2026-12-13", "Commit: abc1234"]) expect(md).toContain(s);
  });
  it("each missed question says what happened, from the run that failed; a passed one says nothing", async () => {
    const full = await results(), bad = await results("wrong_fact");
    // H01 passes twice and fails on its third run only: the reason must come from that run, not from run 1.
    const mixed = full.map((r) => (r.case.id === "H01" ? rollUp(r.case, [r.runs[0]!, r.runs[1]!, bad.find((b) => b.case.id === "H01")!.runs[2]!]) : r));
    const out = buildReport(mixed, META).results;
    expect(out.find((r) => r.id === "H01")!.what_happened).toMatch(/missing \d+ expected fact/);
    expect(out.filter((r) => r.pass).every((r) => r.what_happened === undefined)).toBe(true);
  });
  it("has the seven marks of SPEC 7.3", async () => expect(buildReport(await results(), META).marks).toHaveLength(7));
  it("a release run needs every held-out question asked exactly 3 times, or the report is refused", async () => {
    const full = await results();
    expect(() => buildReport(full, { ...META, release: true })).not.toThrow();
    expect(() => buildReport(full.map((r, i) => (i === 0 ? { ...r, runs: r.runs.slice(0, 2) } : r)), { ...META, release: true })).toThrow(/exactly 3 times/);
    expect(() => buildReport(full.slice(0, 39), { ...META, release: true })).toThrow(/all 40/);
    expect(() => buildReport(full, { ...META, release: true, split: "dev" })).toThrow(/held-out/);
  });
  it("reports the cost per question in US$ at the paid rate, from the price table", async () => {
    const r = buildReport(await results(), { ...META, usd_per_1000_neurons: 0.011 });
    expect(r.measures.median_cost_per_question_usd_paid_rate).toBe("0.00033"); // oracle: 30 Neurons x 0.011 / 1000
    expect(renderMarkdown(r)).toContain("median cost per question usd paid rate: 0.00033");
  });
  it("a development run on a local model says so at the top, and a release run on a local model is refused", async () => {
    const md = renderMarkdown(buildReport(await results(), { ...META, model_location: "local", split: "dev" }));
    expect(md).toContain("Development run on a local model of the same family. Answers will differ from the live demo");
    expect(md.indexOf("Development run")).toBeLessThan(md.indexOf("Model: oracle"));
    expect(renderMarkdown(buildReport(await results(), META))).not.toContain("Development run");
    expect(() => buildReport([], { ...META, release: true, model_location: "local" })).toThrow(/local development run/);
  });
  it("questions that were paused for lack of Neurons are left out of the runs, so a release report is refused until they are done", async () => {
    const full = await results();
    const json = { results: { results: full.flatMap((r) => r.runs.map((run, i) => ({ vars: { case: JSON.stringify(r.case) }, response: { output: JSON.stringify({ score: r.case.id === "H01" && i === 2 ? { ...run, paused: true, pass: false } : run }) } }))) } };
    const back = resultsFromPromptfoo(json, cases);
    expect(back.find((r) => r.case.id === "H01")!.runs).toHaveLength(2);
    expect(() => buildReport(back, { ...META, release: true })).toThrow(/H01 has 2 run/);
  });
});
