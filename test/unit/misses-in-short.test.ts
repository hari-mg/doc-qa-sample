import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Report } from "../../harness/report.ts";

// The sentences on the misses at the top of the Test report (agreed on 2 January 2027) belong to one run: what they say is read out of that run here, and the page holds the same words.
const read = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
type Short = { answered: string; left_unanswered: string };
const { _note: _, ...short } = read<Record<string, Short> & { _note: string }>("config/misses-in-short.json");
const runs = readdirSync("public/results").filter((f) => f !== "index.json").map((f) => read<Report>(`public/results/${f}`));
const js = readFileSync("public/app.js", "utf8");

it("each entry names exactly one published run, and the page holds its words", () => {
  for (const [commit, words] of Object.entries(short)) {
    expect(runs.filter((r) => r.meta.git_commit === commit), commit).toHaveLength(1);
    expect(js).toContain(`"${commit}": { answered: ${JSON.stringify(words.answered)}, left_unanswered: ${JSON.stringify(words.left_unanswered)} }`);
  }
  expect(js.match(/const MISSES_IN_SHORT = \{\n([\s\S]*?)\n\};/)![1]!.split("\n")).toHaveLength(Object.keys(short).length);
});
it("the sentences of 5476a0c are what its answers show", () => {
  const run = runs.find((r) => r.meta.git_commit === "5476a0c")!, missed = run.results.filter((q) => !q.pass);
  const right = missed.filter((q) => q.type.startsWith("answerable")), others = missed.filter((q) => !q.type.startsWith("answerable"));
  expect(right, "the other three").toHaveLength(3);
  for (const q of right) for (const r of q.runs) expect([r.correct_answer, r.missing_facts.length, q.id], "right too: every expected fact in every answer").toEqual([true, 0, q.id]);
  for (const q of right) expect(q.what_happened, q.id).toMatch(/^The answer was right, but it also cited /);
  expect(others.map((q) => [q.id, q.question, q.passed_runs])).toEqual([["H27", "What is the price of installing a dishwasher?", 2]]);
  const answer = others[0]!.runs.find((r) => !r.pass)!.answer!;
  expect(answer.search(/can't give you a price|no price|do not (give|list)|don't (give|list)/i), "said so first").toBeGreaterThanOrEqual(0);
  expect(answer.search(/call-out fee/i), "then named the fee").toBeGreaterThan(answer.search(/can't give you a price|no price|do not (give|list)|don't (give|list)/i));
});
