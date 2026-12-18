// Usage: node scripts/check-set.ts   (prints problems and hints for dev and held-out sets)
import { loadCorpus } from "../harness/corpus.ts";
import { checkSet } from "../harness/check-set.ts";
import { loadCases, validateCases } from "../harness/dataset.ts";

const corpus = await loadCorpus();
let bad = 0;
for (const split of ["dev", "held_out"] as const) {
  const cases = loadCases(split);
  const shape = validateCases(cases, split);
  const { problems, hints } = checkSet(cases, corpus);
  console.log(`\n== ${split}: ${cases.length} questions, ${shape.length + problems.length} problems, ${hints.length} hints`);
  for (const m of [...shape, ...problems]) console.log("PROBLEM", m);
  for (const h of hints) console.log("hint   ", h);
  bad += shape.length + problems.length;
}
process.exit(bad ? 1 : 0);
