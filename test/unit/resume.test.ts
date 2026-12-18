import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileStore, metaMismatch, runResumable, toPromptfooShape, type Ledger, type LedgerStore, type RunOne } from "../../harness/resume.ts";
import { failedRun, pausedRun, type RunScore } from "../../harness/scoring.ts";
import { resultsFromPromptfoo, buildReport } from "../../harness/report.ts";
import { loadCases } from "../../harness/dataset.ts";
import type { Target } from "../../harness/target.ts";
import type { TestCase } from "../../harness/types.ts";

// The release run that remembers (SPEC 7.3, 9): finished (question, run) pairs are kept in a ledger, a pause stops the run, and the next
// day asks only what is missing. These tests use a fake runner and an in-memory ledger: no model, no server.

const mk = (id: string, type: TestCase["type"] = "answerable_one_fact"): TestCase => ({ id, split: "held_out", type, question: `Question ${id}?`, expected_status: type === "handoff" ? "handoff" : type.startsWith("answerable") ? "answered" : "not_in_documents", expected_facts: type.startsWith("answerable") ? ["x"] : [], gold_pages: type.startsWith("answerable") ? ["d01:p1"] : [], allowed_pages: type.startsWith("answerable") ? ["d01:p1"] : [], notes: "" });
const CASES = [mk("H01"), mk("H02"), mk("H03")];
const META = { split: "held_out" as const, runs_per_question: 2, dataset_version: "abc12345", prompt_version: "p2", model: "claude-code:sonnet", git_commit: "deadbee" };
const target: Target = { ask: async () => { throw new Error("the fake runner never asks the target"); }, log: async () => undefined };
const okScore = (c: TestCase): RunScore => ({ case_id: c.id, correct_answer: true, missing_facts: [], correct_source: true, correct_status: true, retrieval_hit: true, unverified_shown: 0, log_complete: null, neurons: 0, latency_ms: 5, pass: true, status: "answered" });

class MemStore implements LedgerStore {
  ledger: Ledger | null = null; saves = 0;
  load() { return this.ledger ? structuredClone(this.ledger) : null; }
  save(l: Ledger) { this.ledger = structuredClone(l); this.saves++; }
}
/** A runner that records every (case, order) it is asked and answers from a script. */
function runner(script: (c: TestCase, n: number) => "ok" | "pause" | "error" = () => "ok") {
  const asked: string[] = []; let inFlight = 0, maxInFlight = 0;
  const fn: RunOne = async (_t, c) => {
    const n = asked.push(c.id); inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 2)); inFlight--;
    const s = script(c, n);
    return s === "ok" ? { score: okScore(c), response: null } : s === "pause" ? { score: pausedRun(c, "pool below reserve"), response: null } : { score: failedRun(c, "target answered HTTP 502"), response: null };
  };
  return Object.assign(fn, { asked, max: () => maxInFlight });
}
const go = (store: MemStore, run: RunOne, extra: Partial<Parameters<typeof runResumable>[0]> = {}) => runResumable({ cases: CASES, repeats: 2, target, store, meta: META, run, concurrency: 1, now: () => "2026-12-17T00:00:00Z", ...extra });

describe("a release run that remembers what it finished", () => {
  it("a fresh run asks every (question, run) pair once, run 1 of every question before run 2, and keeps each one", async () => {
    const store = new MemStore(), run = runner();
    const r = await go(store, run);
    expect(r).toMatchObject({ status: "complete", total: 6, finished: 6, left: 0, asked: 6 });
    expect(run.asked).toEqual(["H01", "H02", "H03", "H01", "H02", "H03"]);
    expect(store.ledger!.rows.map((x) => `${x.case_id}#${x.run}`)).toEqual(["H01#1", "H02#1", "H03#1", "H01#2", "H02#2", "H03#2"]);
    expect(store.ledger!.meta).toMatchObject({ ...META, started_at: "2026-12-17T00:00:00Z" });
  });
  it("saves after every finished pair, so a crash loses at most the ones in flight", async () => {
    const store = new MemStore();
    await go(store, runner());
    expect(store.saves).toBeGreaterThanOrEqual(6);
  });
  it("a pause stops the run: the paused question is not kept, nothing more is asked, and the result says how many are left", async () => {
    const store = new MemStore(), run = runner((_c, n) => (n === 3 ? "pause" : "ok"));
    const r = await go(store, run);
    expect(r).toMatchObject({ status: "paused", total: 6, finished: 2, left: 4, asked: 3 });
    expect(r.reason).toMatch(/pool below reserve/);
    expect(run.asked).toHaveLength(3);
    expect(store.ledger!.rows.map((x) => `${x.case_id}#${x.run}`)).toEqual(["H01#1", "H02#1"]);
  });
  it("the next day asks only the missing pairs and never repeats a finished one", async () => {
    const store = new MemStore();
    await go(store, runner((_c, n) => (n === 3 ? "pause" : "ok")));
    const second = runner();
    const r = await go(store, second);
    expect(r).toMatchObject({ status: "complete", finished: 6, left: 0, asked: 4 });
    expect(second.asked).toEqual(["H03", "H01", "H02", "H03"]);
    expect(store.ledger!.rows).toHaveLength(6);
    expect(new Set(store.ledger!.rows.map((x) => `${x.case_id}#${x.run}`)).size).toBe(6);
    expect(store.ledger!.meta.started_at).toBe("2026-12-17T00:00:00Z");
  });
  it("a complete ledger asks nothing", async () => {
    const store = new MemStore();
    await go(store, runner());
    const run = runner();
    expect(await go(store, run)).toMatchObject({ status: "complete", asked: 0 });
    expect(run.asked).toEqual([]);
  });
  it("with two at a time it never has more than two in flight, and a pause keeps the ones that finished", async () => {
    const store = new MemStore(), run = runner((c, n) => (n === 4 ? "pause" : "ok"));
    const r = await go(store, run, { concurrency: 2 });
    expect(run.max()).toBeLessThanOrEqual(2);
    expect(r.status).toBe("paused");
    expect(r.finished + r.left).toBe(6);
    expect(store.ledger!.rows.length).toBe(r.finished);
    expect(r.asked).toBeLessThanOrEqual(5);
  });
  it("a failed question stays in the ledger as a failure (it is an honest miss); --retry-errors asks it again", async () => {
    const store = new MemStore();
    await go(store, runner((c) => (c.id === "H02" ? "error" : "ok")));
    expect(store.ledger!.rows.filter((x) => x.score.error)).toHaveLength(2);
    const again = runner();
    expect(await go(store, again)).toMatchObject({ asked: 0, status: "complete" });
    const retry = runner();
    const r = await go(store, retry, { retryErrors: true });
    expect(retry.asked).toEqual(["H02", "H02"]);
    expect(r).toMatchObject({ status: "complete", finished: 6 });
    expect(store.ledger!.rows.filter((x) => x.score.error)).toHaveLength(0);
    expect(store.ledger!.rows).toHaveLength(6);
  });
  it("refuses to mix runs: a ledger from another dataset, prompt, model or run count is not resumed", async () => {
    const store = new MemStore();
    await go(store, runner((_c, n) => (n === 2 ? "pause" : "ok")));
    for (const change of [{ dataset_version: "other" }, { prompt_version: "p3" }, { model: "claude-code:opus" }, { runs_per_question: 3 }]) {
      const run = runner();
      await expect(go(store, run, { meta: { ...META, ...change } }), JSON.stringify(change)).rejects.toThrow(/does not match/);
      expect(run.asked).toEqual([]);
    }
    expect(store.ledger!.rows).toHaveLength(1);
  });
  it("--fresh starts over with the new settings and drops the old rows", async () => {
    const store = new MemStore();
    await go(store, runner());
    const run = runner();
    const r = await go(store, run, { fresh: true, meta: { ...META, prompt_version: "p3" } });
    expect(r).toMatchObject({ status: "complete", asked: 6 });
    expect(store.ledger!.meta.prompt_version).toBe("p3");
  });
  it("metaMismatch names each setting that differs and ignores the start time and the commit", () => {
    const ex = { ...META, started_at: "x" };
    expect(metaMismatch(ex, META)).toEqual([]);
    expect(metaMismatch(ex, { ...META, git_commit: "other" })).toEqual([]);
    expect(metaMismatch(ex, { ...META, model: "m2", prompt_version: "p9" })).toEqual([expect.stringContaining("model"), expect.stringContaining("prompt_version")]);
  });
});

describe("the ledger feeds the report the existing way", () => {
  it("toPromptfooShape gives resultsFromPromptfoo one row per finished pair, so a complete ledger rolls up to every question with its runs", async () => {
    const store = new MemStore();
    await go(store, runner());
    const results = resultsFromPromptfoo(toPromptfooShape(store.ledger!), CASES);
    expect(results.map((r) => [r.case.id, r.runs.length])).toEqual([["H01", 2], ["H02", 2], ["H03", 2]]);
  });
  it("a ledger with a question short of its runs is refused by the release report, as before", async () => {
    const store = new MemStore();
    await go(store, runner((_c, n) => (n === 5 ? "pause" : "ok")));
    const results = resultsFromPromptfoo(toPromptfooShape(store.ledger!), CASES);
    expect(() => buildReport(results, { time_utc: "t", git_commit: "c", model: "m", judge: "none", prompt_version: "p2", price_table_date: "d", dataset_version: "v", split: "held_out", runs_per_question: 3, release: true })).toThrow(/not a valid release run/);
  });
  it("a real 40-question held-out ledger of 3 runs builds a valid release report", async () => {
    const cases = loadCases("held_out");
    const store = new MemStore();
    await runResumable({ cases, repeats: 3, target, store, meta: { ...META, runs_per_question: 3 }, run: async (_t, c) => ({ score: okScore(c), response: null }), concurrency: 4 });
    expect(store.ledger!.rows).toHaveLength(120);
    const results = resultsFromPromptfoo(toPromptfooShape(store.ledger!), cases);
    expect(results).toHaveLength(40);
    expect(() => buildReport(results, { time_utc: "t", git_commit: "c", model: "m", judge: "none", prompt_version: "p2", price_table_date: "d", dataset_version: "v", split: "held_out", runs_per_question: 3, release: true, usd_per_1000_neurons: 0.011 })).not.toThrow();
  });
});

describe("the file ledger", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "ledger-"));
  it("is absent until the first save, round-trips, and leaves no temporary file behind", () => {
    const d = dir();
    try {
      const s = new FileStore(join(d, "sub", "ledger.json"));
      expect(s.load()).toBeNull();
      const l: Ledger = { meta: { ...META, started_at: "t" }, rows: [{ case_id: "H01", run: 1, case: JSON.stringify(CASES[0]), score: okScore(CASES[0]!), response: null, at: "t" }] };
      s.save(l); s.save(l);
      expect(s.load()).toEqual(l);
      expect(readdirSync(join(d, "sub"))).toEqual(["ledger.json"]);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a ledger file that is not valid JSON is an error, never an empty start (it would hide finished runs)", () => {
    const d = dir();
    try {
      const p = join(d, "ledger.json");
      new FileStore(p).save({ meta: { ...META, started_at: "t" }, rows: [] });
      expect(existsSync(p)).toBe(true);
      writeFileSync(p, "{not json");
      expect(() => new FileStore(p).load()).toThrow(/ledger/i);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
});
