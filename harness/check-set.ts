// "The set is tested too" (SPEC 7.1): every expected fact must appear on a gold page of its question, every page
// reference must exist, and facts that also match pages outside allowed_pages are listed so a person can decide.
import { normalise } from "./normalise.ts";
import { isAnswerable } from "./dataset.ts";
import type { Corpus } from "./corpus.ts";
import type { PageRef, TestCase } from "./types.ts";

export type SetCheck = { problems: string[]; hints: string[] };

export function checkSet(cases: TestCase[], corpus: Corpus): SetCheck {
  const problems: string[] = [];
  const hints: string[] = [];
  const norm = new Map<PageRef, string>([...corpus.pages].map(([k, v]) => [k, normalise(v)]));
  for (const c of cases) {
    if (!isAnswerable(c.type)) continue;
    for (const p of [...c.gold_pages, ...c.allowed_pages]) if (!norm.has(p)) problems.push(`${c.id}: page ${p} does not exist`);
    for (const f of c.expected_facts) {
      const re = new RegExp(f, "i");
      const onGold = c.gold_pages.filter((p) => re.test(norm.get(p) ?? ""));
      const onAllowed = c.allowed_pages.filter((p) => re.test(norm.get(p) ?? ""));
      if (onGold.length === 0 && onAllowed.length === 0) problems.push(`${c.id}: fact /${f}/ is on none of the gold or allowed pages`);
      else if (onGold.length === 0) problems.push(`${c.id}: fact /${f}/ is not on a gold page (only on ${onAllowed.join(", ")})`);
      const elsewhere = [...norm].filter(([p, t]) => !c.allowed_pages.includes(p) && re.test(t)).map(([p]) => p);
      if (elsewhere.length) hints.push(`${c.id}: /${f}/ also matches ${elsewhere.join(", ")}, not in allowed_pages`);
    }
  }
  return { problems, hints };
}
