// How often the check takes a right answer away is said in three places; each number comes from the published answers (31 Dec 2026, part 2, item 13).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Answer = { status: string; main_point_removed: boolean; points: { text: string; quotes: { document: string; page: number; quote: string }[] }[] };
const sets = (JSON.parse(readFileSync("docs/release/new-questions.json", "utf8")) as { sets: { questions: { question: string; answers: Answer[] }[] }[] }).sets;
const count = (i: number) => { const answered = sets[i]!.questions.flatMap((q) => q.answers).filter((a) => a.status === "answered"); return { questions: sets[i]!.questions.length, answered: answered.length, removed: answered.filter((a) => a.main_point_removed).length }; };
const [first, second] = [count(0), count(1)];

describe("how often the check removes a right answer", () => {
  it("every question was asked three times, and no answer stands without a quote", () => {
    for (const s of sets) for (const q of s.questions) { expect(q.answers, q.question).toHaveLength(3); for (const a of q.answers) for (const p of a.points) expect(p.quotes.length, p.text).toBeGreaterThan(0); }
  });
  it.each(["public/app.js", "README.md", "docs/what-broke.md"])("%s says what the answers show", (file) => {
    const text = readFileSync(file, "utf8");
    expect(text).toMatch(new RegExp(`${first!.questions} (?:new )?questions[^.]{0,130}\\b${first!.removed} of ${first!.answered}\\b`));
    expect(text).toMatch(new RegExp(`${second!.questions} more (?:new questions )?lost ${second!.removed === 0 ? "none" : second!.removed} of ${second!.answered}\\b`));
  });
});
