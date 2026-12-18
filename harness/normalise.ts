// Normalising numbers, units and dates before matching (SPEC 7.2, score 1). Pure and tested.
const WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18",
  nineteen: "19", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90",
};
const WORD_RE = new RegExp(`\\b(${Object.keys(WORDS).join("|")})\\b(?=[\\s-]+(?:months?|days?|hours?|minutes?|years?|business|per|percent|per cent|%|dollars?|times|km|kw|db|mm|cm|metres?|meters?|place|kg|miles?|nights?|weeks?))`, "g");

export function normalise(input: string): string {
  let s = input.toLowerCase();
  s = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, "-");
  s = s.replace(/ /g, " ");
  s = s.replace(/(\d),(?=\d{3}\b)/g, "$1"); // 1,000 -> 1000
  s = s.replace(/\bper\s?cent\b|\bpercent\b/g, "%").replace(/(\d)\s+%/g, "$1%");
  s = s.replace(/(?:us\s?)?\$\s+(?=\d)/g, "$").replace(/\b(\d+(?:\.\d+)?)\s*(?:usd|us dollars?|dollars?)\b/g, "$$$1");
  s = s.replace(/\$(\d+)\.00\b/g, "$$$1");
  s = s.replace(WORD_RE, (w) => WORDS[w] ?? w);
  s = s.replace(/(\d)-(?=[a-z])/g, "$1 "); // 12-month -> 12 month
  s = s.replace(/\bcan['’]?t\b/g, "cannot").replace(/\bwon't\b/g, "will not").replace(/(\w)n't\b/g, "$1 not"); // can't -> cannot, isn't -> is not
  s = s.replace(/\b(\d+)\s*(?:-|–|to)\s*(\d+)(?=\s+(?:business |working )?(?:days?|months?|hours?|minutes?|weeks?|years?)\b)/g, "$1 to $2"); // 5-10 business days -> 5 to 10 business days
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/** True when every pattern matches the normalised text. Patterns are written against normalised text. */
export function factsMatch(patterns: string[], text: string): { ok: boolean; missing: string[] } {
  const t = normalise(text);
  const missing = patterns.filter((p) => !new RegExp(p, "i").test(t));
  return { ok: missing.length === 0, missing };
}

/** Quote verification used by the harness: the same function the Worker uses (SPEC 3.1 step 6). */
export { quoteAppearsOnPage as quoteOnPage } from "../src/verify.ts";
