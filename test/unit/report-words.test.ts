import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MARK_WORDS, MEASURE_WORDS } from "../../harness/report.ts";

const js = readFileSync("public/app.js", "utf8");
it("the Test report screen and REPORT.md say the marks and measures in the same words", () => {
  for (const [name, words] of [...Object.entries(MARK_WORDS), ...Object.entries(MEASURE_WORDS)]) expect(js, name).toContain(words);
});
it("every measure that a published run holds has words, so no internal name reaches a reader", () => {
  for (const { id } of JSON.parse(readFileSync("public/results/index.json", "utf8")) as { id: string }[]) {
    const run = JSON.parse(readFileSync(`public/results/${id}.json`, "utf8")) as { measures: Record<string, string> };
    for (const k of Object.keys(run.measures)) expect(MEASURE_WORDS, id).toHaveProperty(k);
  }
});
