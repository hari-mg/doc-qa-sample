// Usage: TARGET_URL=<demo or local worker> HARNESS_KEY=<key> node scripts/make-examples.ts [--out docs/release/saved-examples.json]
// Asks the working model (Claude Sonnet through `claude -p`, harness/claude-code-target.ts) the saved examples' questions through the demo's own retrieval and prompt,
// and writes what it answered, with every citation already checked against its page by the same verify code the Worker uses (SPEC 3.1 step 2: the saved examples are regenerated at each release run).
// It writes only the output file; src/examples.ts is then updated from it and test/unit/examples.test.ts re-checks every quote against the corpus.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ClaudeCodeTarget } from "../harness/claude-code-target.ts";
import { EXAMPLE_GROUPS } from "../src/examples.ts";

const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1]! : "docs/release/saved-examples.json";
const baseUrl = process.env.TARGET_URL, harnessKey = process.env.HARNESS_KEY;
if (!baseUrl || !harnessKey) { console.error("set TARGET_URL and HARNESS_KEY"); process.exit(2); }
const target = new ClaudeCodeTarget({ baseUrl, harnessKey, model: process.env.CLAUDE_MODEL ?? "sonnet", ...(process.env.CLAUDE_EFFORT ? { effort: process.env.CLAUDE_EFFORT } : {}) });
// The two hand-off examples never reach a model (the demo offers a person by rule), so only the other four are asked.
const items = EXAMPLE_GROUPS.flatMap((g) => g.items).filter((i) => i.saved.status !== "handoff");
const results = [];
for (const item of items) {
  const r = await target.ask(item.question);
  results.push({ id: item.id, question: item.question, status: r.status, parts: r.parts, model: r.model, prompt_version: undefined as string | undefined });
  console.log(`${item.id}: ${r.status}, ${r.parts.flatMap((p) => p.citations).length} citations`);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ generated_at: new Date().toISOString(), results }, null, 2));
console.log(`wrote ${out}`);
