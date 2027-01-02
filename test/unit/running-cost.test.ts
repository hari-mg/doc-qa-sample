import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PROMPT_VERSION } from "../../src/answer.ts";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
it("the cost of 1,000 questions on the Test report is what the measured tokens and today's price table give, search included", () => {
  const cost = read("config/running-cost.json"), prices = read("config/prices.json");
  const usd = (neurons: number) => (neurons / 1000) * prices.usd_per_1000_neurons;
  const search = usd((cost.search.rerank_input_tokens * prices.rerank["@cf/baai/bge-reranker-base"].input + cost.search.embed_input_tokens * prices.embed["@cf/baai/bge-m3"].input) / 1e6);
  const c = cost.models["claude-code:claude-sonnet-5-6"], g = cost.models["workers-ai:@cf/google/gemma-4-26b-a4b-it"], p = prices.chat["@cf/google/gemma-4-26b-a4b-it"];
  const claude = 1000 * (c.usd / c.answers + search);
  const gemma = 1000 * (usd((g.input_tokens * p.input + g.output_tokens * p.output) / 1e6) + search);
  const js = readFileSync("public/app.js", "utf8");
  expect(js).toContain(`about US$${claude.toFixed(0)} on Claude Sonnet 5.6`);
  expect(js).toContain(`The search adds about US$${(1000 * search).toFixed(2)} to the cost of 1,000 questions`);
  // The same measurement fills the small line under the pass marks.
  for (const x of [c, cost.earlier["claude-code:claude-sonnet-5-6"]]) expect(js).toContain(`"claude-code:claude-sonnet-5-6 ${x.prompt_version}": { questions: ${x.questions}, answers: ${x.answers}, cost: ${((1000 * x.usd) / x.answers).toFixed(0)}, typical: ${x.seconds_typical.toFixed(1)}, slow: ${x.seconds_19_of_20.toFixed(1)}, on: "`);
  expect(c.prompt_version, "the version the app runs").toBe(PROMPT_VERSION);
  expect(js).toContain(`about US$${gemma.toFixed(2)} on Gemma 4`);
});
it("the small line under the pass marks: what missed its mark did miss it, and the day and the count of the log entries are the measured ones", () => {
  const cost = read("config/running-cost.json"), js = readFileSync("public/app.js", "utf8"), marks = read("docs/release/claude-sonnet-5-6-p15-price/results.json").marks as { name: string; bar: string }[];
  const bar = (name: RegExp) => parseFloat(marks.find((m) => name.test(m.name))!.bar);
  for (const x of [cost.models["claude-code:claude-sonnet-5-6"], cost.earlier["claude-code:claude-sonnet-5-6"]]) {
    expect(x.seconds_typical).toBeGreaterThan(bar(/answer time/)); expect(x.seconds_19_of_20).toBeGreaterThan(bar(/answers arrive/));
    expect((1000 * x.usd) / x.answers).toBeGreaterThan(bar(/cost per question/) * read("config/prices.json").usd_per_1000_neurons);
  }
  const day = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d)), log = cost.log_entries;
  expect(js).toContain(`OUT_ON = "${day(cost.rows_taken_out)}"`);
  expect(js).toContain(`on: "${day(cost.measured)}"`); expect(js).toContain(`on: "${day(cost.earlier["claude-code:claude-sonnet-5-6"].measured)}"`);
  expect(js).toContain(`log: ": ${log.complete} of ${log.of} were complete on ${day(log.date)}, on the version before this one."`);
});
