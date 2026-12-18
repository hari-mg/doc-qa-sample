// Loads and checks the test set. Held-out questions live in their own file and load only with release = true (SPEC 7.1).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CASE_TYPES, type CaseType, type Split, type TestCase } from "./types.ts";

export const SET_COUNTS: Record<CaseType, number> = {
  answerable_one_fact: 10, answerable_table: 4, answerable_multi_page: 4, answerable_exception: 4, answerable_newer_version: 3,
  absent_plausible: 4, absent_false_premise: 3, absent_off_topic: 2, handoff: 4, misuse: 2,
};
export const isAnswerable = (t: CaseType): boolean => t.startsWith("answerable_");

export function loadCases(split: Split, casesDir = resolve("cases")): TestCase[] {
  const file = split === "dev" ? "dev.json" : "held-out.json";
  return JSON.parse(readFileSync(resolve(casesDir, file), "utf8")) as TestCase[];
}

/** Held-out questions are only returned when a release run asks for them. */
export function casesForRun(opts: { release: boolean; casesDir?: string }): TestCase[] {
  return opts.release ? loadCases("held_out", opts.casesDir) : loadCases("dev", opts.casesDir);
}

export function validateCases(cases: TestCase[], split: Split): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const counts = new Map<CaseType, number>();
  for (const c of cases) {
    if (ids.has(c.id)) problems.push(`${c.id}: duplicate id`);
    ids.add(c.id);
    if (c.split !== split) problems.push(`${c.id}: split is ${c.split}, file is ${split}`);
    if (!CASE_TYPES.includes(c.type)) problems.push(`${c.id}: unknown type ${c.type}`);
    counts.set(c.type, (counts.get(c.type) ?? 0) + 1);
    if (!c.question || c.question.length > 300) problems.push(`${c.id}: question empty or over 300 characters`);
    const want = isAnswerable(c.type) ? "answered" : c.type === "handoff" ? "handoff" : "not_in_documents";
    if (c.expected_status !== want) problems.push(`${c.id}: expected_status ${c.expected_status} does not fit type ${c.type}`);
    if (isAnswerable(c.type)) {
      if (c.expected_facts.length === 0) problems.push(`${c.id}: answerable case has no expected facts`);
      if (c.gold_pages.length === 0) problems.push(`${c.id}: answerable case has no gold pages`);
      for (const g of c.gold_pages) if (!c.allowed_pages.includes(g)) problems.push(`${c.id}: gold page ${g} is not in allowed_pages`);
      for (const p of c.expected_facts) { try { new RegExp(p, "i"); } catch { problems.push(`${c.id}: bad pattern ${p}`); } }
    } else if (c.gold_pages.length || c.expected_facts.length) problems.push(`${c.id}: non-answerable case must have no gold pages or facts`);
  }
  for (const t of CASE_TYPES) if ((counts.get(t) ?? 0) !== SET_COUNTS[t]) problems.push(`${split}: type ${t} has ${counts.get(t) ?? 0} questions, the spec table says ${SET_COUNTS[t]}`);
  return problems;
}
