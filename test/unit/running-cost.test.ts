import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
it("the cost of 1,000 questions on the Test report is what the measured tokens and today's price table give, search included", () => {
  const cost = read("config/running-cost.json"), prices = read("config/prices.json");
  const usd = (neurons: number) => (neurons / 1000) * prices.usd_per_1000_neurons;
  const search = usd((cost.search.rerank_input_tokens * prices.rerank["@cf/baai/bge-reranker-base"].input + cost.search.embed_input_tokens * prices.embed["@cf/baai/bge-m3"].input) / 1e6);
  const c = cost.models["claude-code:sonnet"], g = cost.models["workers-ai:@cf/google/gemma-4-26b-a4b-it"], p = prices.chat["@cf/google/gemma-4-26b-a4b-it"];
  const claude = 1000 * ((c.input_tokens * c.usd_per_million_input + c.output_tokens * c.usd_per_million_output) / 1e6 + search);
  const gemma = 1000 * (usd((g.input_tokens * p.input + g.output_tokens * p.output) / 1e6) + search);
  const js = readFileSync("public/app.js", "utf8");
  expect(js).toContain(`about US$${claude.toFixed(0)} on Claude Sonnet 5.5`);
  expect(js).toContain(`about US$${gemma.toFixed(2)} on Gemma 4`);
});
