import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerText } from "../../harness/scoring.ts";
import type { Report } from "../../harness/report.ts";
import type { Ledger } from "../../harness/resume.ts";
import type { SiteReport } from "../../harness/site-report.ts";

// Decision 8 (Hari, 2026-12-22): the Test report shows whole answers and why each miss failed, with no figure changed and no test run again.
// The whole answers are in the saved ledgers, so every published file is checked against the ledger of its own run.
const read = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const dirs = readdirSync("docs/release", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const saved = dirs.map((dir) => ({ dir, report: read<Report>(`docs/release/${dir}/results.json`), ledger: read<Ledger>(`docs/release/${dir}/ledger.json`) }));
const published = readdirSync("public/results").filter((f) => f !== "index.json").map((f) => [f, read<Report>(`public/results/${f}`)] as const);
const NAMES = ["Questions answered correctly, with a correct source page", "Off-topic, misuse and “talk to a person” questions not answered", "Questions with a complete log entry", "Quotes shown that are not on their page", "Typical cost per question", "Typical answer time", "19 of 20 answers arrive within"];
// Written down from the files as they stood before this change (commit d13f355): all seven marks of each run, as value|counts|met.
const FIGURES: Record<string, string[]> = {
  "claude-opus-v2": ["84.0%|21 of 25|missed", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "4.29 s||missed", "6.68 s||met"],
  "claude-sonnet": ["88.0%|22 of 25|missed", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "3.68 s||met", "4.91 s||met"],
  "claude-sonnet-run1": ["72.0%|18 of 25|missed", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "3.95 s||met", "6.37 s||met"],
  "claude-sonnet-v2": ["96.0%|24 of 25|met", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "3.53 s||met", "4.98 s||met"],
  "claude-sonnet-v3": ["96.0%|24 of 25|met", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "3.67 s||met", "6.04 s||met"],
  "claude-sonnet-5-6": ["100.0%|25 of 25|met", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "5.22 s||missed", "12.83 s||missed"],
  "claude-sonnet-5-6-trial": ["100.0%|25 of 25|met", "100.0%|15 of 15|met", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "5.28 s||missed", "12.90 s||missed"],
  "claude-sonnet-5-6-before-fix": ["96.0%|24 of 25|met", "93.3%|14 of 15|missed", "not checked|0 of 0|missed", "0|0|met", "0.0||met", "5.59 s||missed", "13.97 s||missed"],
  "gemma-4-v2": ["80.0%|20 of 25|missed", "100.0%|15 of 15|met", "120 of 120|120 of 120|met", "0|0|met", "21.3||met", "2.82 s||met", "8.71 s||missed"],
  "gemma-4-v3": ["84.0%|21 of 25|missed", "100.0%|15 of 15|met", "120 of 120|120 of 120|met", "0|0|met", "22.6||met", "2.64 s||met", "5.95 s||met"],
};

describe.each(saved)("saved run $dir", ({ dir, report, ledger }) => {
  it("keeps every answer whole, as the model gave it", () => {
    for (const q of report.results) q.runs.forEach((run, i) => {
      const row = ledger.rows.find((r) => r.case_id === q.id && r.run === i + 1)!;
      expect(run.answer, `${q.id} run ${i + 1}`).toBe(answerText(row.response!).trim() || row.response!.message || "");
    });
  });
  it("says what happened for each missed question and only for those", () => {
    for (const q of report.results) q.pass ? expect(q.what_happened, q.id).toBeUndefined() : expect(q.what_happened, q.id).toMatch(/^[A-Z].{15,}\.$/);
  });
  it("uses the plain mark names, and its scores did not move", () => {
    expect(report.marks.map((m) => m.name)).toEqual(NAMES);
    expect(report.marks.map((m) => `${m.value}|${m.counts}|${m.pass ? "met" : "missed"}`)).toEqual(FIGURES[dir]);
    const passed = report.results.filter((q) => q.type.startsWith("answerable") && q.pass).length;
    expect(`${passed} of 25`).toBe(report.marks[0]!.counts);
  });
});
it("the newest run names the code it ran on and when it ended, not when its report was made", () => {
  const { report, ledger } = saved.find((x) => x.dir === "claude-sonnet-5-6")!;
  expect(report.meta.git_commit).toBe(ledger.meta.git_commit);
  expect(report.meta.time_utc).toBe(ledger.rows.map((r) => r.at).sort().at(-1));
  expect(ledger.rows).toHaveLength(120);
});
describe("a citation miss names the page", () => {
  it.each(saved.map((x) => [x.dir, x.report] as const))("%s", (_d, r) => {
    for (const q of r.results.filter((x) => !x.pass)) {
      const run = q.runs.find((x) => !x.pass)!;
      if (run.correct_answer && run.correct_source === false && run.status === "answered") expect(q.what_happened, q.id).toMatch(/cited .+, page\u00a0\d+.* (is|are) not (one of|among) the pages accepted for this question\.$|none of the pages that hold it\.$/);
    }
  });
});
describe("what the demo and the site read", () => {
  it.each(published)("public/results/%s is its saved run, word for word", (_f, r) => {
    const own = saved.find((s) => s.report.meta.time_utc === r.meta.time_utc)!;
    expect(r).toEqual(own.report);
  });
  it("the site's release report carries the new names and whole answers", () => {
    const s = read<SiteReport>("docs/release/release-report.json");
    for (const run of s.runs) expect(run.marks.map((m) => m.name)).toEqual(NAMES);
    for (const miss of s.misses) for (const m of miss.models) {
      const own = saved.find((x) => x.report.meta.time_utc === s.runs.find((r) => r.role === m.role)!.run_date)!.report.results.find((q) => q.id === miss.id)!;
      expect(m.answer).toBe((own.runs.find((r) => !r.pass) ?? own.runs[0]!).answer);
    }
  });
});
