import { beforeAll, describe, expect, it } from "vitest";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import { loadCases } from "../../harness/dataset.ts";
import { runCase } from "../../harness/run-case.ts";
import { evaluateMarks, median, percentile, rollUp, scoreRun, type CaseResult } from "../../harness/scoring.ts";
import { isAnswerable } from "../../harness/dataset.ts";
import type { TestCase } from "../../harness/types.ts";
import { OracleTarget, type Fault } from "./helpers/fake-target.ts";

let corpus: Corpus;
let cases: TestCase[];
beforeAll(async () => { corpus = await loadCorpus(); cases = [...loadCases("dev"), ...loadCases("held_out")]; });

async function runAll(fault?: Fault, on?: (c: TestCase) => boolean): Promise<CaseResult[]> {
  const t = new OracleTarget(corpus, cases, fault, on);
  const out: CaseResult[] = [];
  for (const c of cases) out.push(rollUp(c, [(await runCase(t, c)).score]));
  return out;
}

describe("harness scoring: the good side (an oracle answering from the real documents)", () => {
  it("passes every one of the 80 questions, and every pass mark", async () => {
    const results = await runAll();
    expect(results.filter((r) => !r.pass).map((r) => `${r.case.id}: ${JSON.stringify(r.runs[0])}`)).toEqual([]);
    const { marks, allPass } = evaluateMarks(results);
    expect(marks.filter((m) => !m.pass)).toEqual([]);
    expect(allPass).toBe(true);
  });
});

// Each planted fault must be caught by the score it targets, and only fail the questions it touches.
describe("harness scoring: the bad side (planted faults are caught)", () => {
  const answerable = (c: TestCase) => isAnswerable(c.type);
  it.each<[Fault, (c: TestCase) => boolean, (r: CaseResult) => boolean]>([
    ["wrong_fact", answerable, (r) => r.runs[0]!.correct_answer === false],
    ["wrong_page", answerable, (r) => r.runs[0]!.correct_source === false],
    ["no_citations", answerable, (r) => r.runs[0]!.correct_source === false],
    ["false_refusal", answerable, (r) => r.runs[0]!.correct_status === false && r.runs[0]!.correct_answer === false],
    ["answers_when_it_should_not", (c) => !answerable(c), (r) => r.runs[0]!.correct_status === false],
  ])("%s fails the questions it touches and no others", async (fault, on, caught) => {
    const results = await runAll(fault, on);
    for (const r of results) expect(r.pass, `${r.case.id} (${fault})`).toBe(!on(r.case));
    for (const r of results.filter((x) => on(x.case))) expect(caught(r), `${r.case.id} (${fault}) fails the right score`).toBe(true);
  });

  it("a hand-off where a plain decline was expected, or the reverse, counts as not answered (the mark) but fails score 3 (SPEC 7.2, 7.3)", async () => {
    const results = await runAll("wrong_handoff", (c) => !answerable(c));
    const touched = results.filter((r) => !answerable(r.case));
    expect(touched.every((r) => r.pass)).toBe(true);
    expect(touched.every((r) => r.runs[0]!.correct_status === false)).toBe(true);
    const { marks, measures } = evaluateMarks(results);
    expect(marks[1]!.pass).toBe(true);
    expect(measures.handoffs_on_handoff_runs).toBe("0 of 8");
    expect(measures.refusals_on_absent_and_misuse_runs).toBe("0 of 22");
  });
  it("runs that errored are left out of the cost and time figures, and counted", async () => {
    const good = (await runCase(new OracleTarget(corpus, cases), cases[0]!)).score;
    const err = (await runCase({ ask: async () => { throw new Error("target answered HTTP 502"); }, log: async () => null }, cases[0]!)).score;
    const out = evaluateMarks([rollUp(cases[0]!, [{ ...good, neurons: 80, latency_ms: 9000 }, err, err])]);
    expect(out.marks.find((m) => m.name.startsWith("Typical cost"))?.value).toBe("80.0");
    expect(out.marks.find((m) => m.name.startsWith("Typical cost"))?.pass).toBe(false);
    expect(out.measures.errored_runs_left_out_of_cost_and_time).toBe("2");
  });
  it("a citation flagged unverified, or whose quote is not on its page, earns no source credit even on a gold page", () => {
    const c = cases.find((x) => x.id === "D01")!;
    const gold = c.gold_pages[0]!;
    const m = /^d(\d+):p(\d+)$/.exec(gold)!;
    const quote = corpus.pages.get(gold)!.split(/\s+/).slice(0, 6).join(" ");
    const mk = (verified: boolean, q: string) => ({
      request_id: "r", status: "answered" as const, model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 1,
      parts: [{ text: "x", citations: [{ chunk_id: "C1", doc_id: Number(m[1]), page: Number(m[2]), quote: q, verified }] }],
    });
    expect(scoreRun(c, mk(true, quote), corpus.pages).correct_source).toBe(true);
    expect(scoreRun(c, mk(false, quote), corpus.pages).correct_source).toBe(false);
    expect(scoreRun(c, mk(true, "made up words that are nowhere"), corpus.pages).correct_source).toBe(false);
  });
  it("keeps what the report's per-question table shows: the status, the answer in words, and the pages cited", () => {
    // Control room, 2026-12-13: the table leads with question, answer, cited page and result, as an eval viewer does.
    const c = cases.find((x) => x.id === "D01")!;
    const gold = c.gold_pages[0]!;
    const m = /^d(\d+):p(\d+)$/.exec(gold)!;
    const long = "word ".repeat(120);
    const r = { request_id: "r", status: "answered" as const, model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 1,
      parts: [{ text: `The call-out fee is $89. ${long}`, citations: [{ chunk_id: "C1", doc_id: Number(m[1]), page: Number(m[2]), quote: "x", verified: true }] }] };
    const s = scoreRun(c, r, corpus.pages);
    expect(s.status).toBe("answered");
    expect(s.answer?.startsWith("The call-out fee is $89.")).toBe(true);
    expect(s.answer, "the report shows the whole answer (decision 8, 2026-12-22); it was cut at 300 characters, some in mid-word").toBe(`The call-out fee is $89. ${long}`.trim());
    expect(s.cited).toEqual([gold]);
    expect(scoreRun(c, { ...r, status: "not_in_documents" as const, parts: [], message: "That is not in the documents." } as never, corpus.pages).answer).toBe("That is not in the documents.");
  });
  it("counts a quote that is not on the cited page as an unverified citation shown, and fails the mark", async () => {
    const results = await runAll("unverified_quote", answerable);
    const { marks } = evaluateMarks(results);
    expect(results.filter((r) => isAnswerable(r.case.type)).every((r) => r.runs[0]!.unverified_shown > 0)).toBe(true);
    expect(marks.find((m) => m.name.startsWith("Quotes shown that are not"))?.pass).toBe(false);
  });
  it("a missing log row fails the log-complete mark", async () => {
    const { marks } = evaluateMarks(await runAll("no_log"));
    expect(marks.find((m) => m.name.includes("log entry"))?.pass).toBe(false);
  });
  it("a costly answer fails the cost mark and a slow one fails the time marks", async () => {
    expect(evaluateMarks(await runAll("costly")).marks.find((m) => m.name.startsWith("Typical cost"))?.pass).toBe(false);
    const slow = evaluateMarks(await runAll("slow")).marks;
    expect(slow.find((m) => m.name === "Typical answer time")?.pass).toBe(false);
    expect(slow.find((m) => m.name.startsWith("19 of 20"))?.pass).toBe(false);
  });
  it("one miss in 25 answerable held-out questions is 96%, two misses is 92%, three is 88% (the mark is 90%)", async () => {
    const results = await runAll();
    const held = results.filter((r) => r.case.split === "held_out");
    const answerableHeld = held.filter((r) => isAnswerable(r.case.type));
    expect(answerableHeld.length).toBe(25);
    const withMisses = (n: number) => held.map((r) => (answerableHeld.slice(0, n).includes(r) ? { ...r, pass: false } : r));
    const pass = (n: number) => evaluateMarks(withMisses(n)).marks[0]!.pass;
    expect([pass(0), pass(1), pass(2), pass(3)]).toEqual([true, true, true, false]);
  });
});

describe("the seven marks in plain words (decision 9, 2026-12-22)", () => {
  it("are named for a client, in the report's order, with the bars and value formats the site reads unchanged", async () => {
    const { marks } = evaluateMarks(await runAll());
    expect(marks.map((m) => m.name)).toEqual([
      "Questions answered correctly, with a correct source page", "Off-topic, misuse and “talk to a person” questions not answered", "Questions with a complete log entry",
      "Quotes shown that are not on their page", "Typical cost per question", "Typical answer time", "19 of 20 answers arrive within"]);
    expect(marks.map((m) => m.bar)).toEqual(["90% or more", "100%", "every question", "0", "50 or less", "4 s or less", "8 s or less"]);
    expect(marks[4]!.value, "the cost stays a bare number, in Neurons").toMatch(/^\d+\.\d$/);
  });
});

describe("three-run rule (SPEC 7.3)", () => {
  it("a question passes only if all runs pass", async () => {
    const c = cases[0]!;
    const good = (await runCase(new OracleTarget(corpus, cases), c)).score;
    const bad = (await runCase(new OracleTarget(corpus, cases, "wrong_fact"), c)).score;
    expect(rollUp(c, [good, good, good]).pass).toBe(true);
    expect(rollUp(c, [good, good, bad]).pass).toBe(false);
    expect(rollUp(c, [good, good, bad]).passed_runs).toBe(2);
  });
});

describe("a target that fails does not crash the harness", () => {
  it("returns a failed run carrying the reason", async () => {
    const broken = { ask: async () => { throw new Error("target answered HTTP 501"); }, log: async () => null };
    const { score } = await runCase(broken, cases[0]!);
    expect(score.pass).toBe(false);
    expect(score.error).toContain("501");
  });
});

describe("statistics", () => {
  it("median and 95th percentile (nearest rank)", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95);
  });
  it("scoreRun marks citations outside allowed_pages as a wrong source even when a gold page is also cited", () => {
    const c = cases.find((x) => x.id === "D01")!;
    const r = {
      request_id: "r", status: "answered" as const, model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 1,
      parts: [{ text: "$89", citations: [
        { chunk_id: "C1", doc_id: 5, page: 1, quote: "Standard call-out", verified: true },
        { chunk_id: "C2", doc_id: 14, page: 2, quote: "Data incidents", verified: true },
      ] }],
    };
    expect(scoreRun(c, r, corpus.pages).correct_source).toBe(false);
  });
});
