import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { datesIn, forTheCase, labelled, labelOf, type DocumentInfo } from "../../src/labels.ts";
import type { Chunk } from "../../src/types.ts";

// Retest rows 30 and 31 (2026-12-30): a real quote for another case. Every passage names its document and case, and code leaves out a version whose dates do not fit.
const TODAY = new Date("2026-12-30T04:00:00Z");
const documents = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as DocumentInfo[];
const chunks: Chunk[] = documents.map((d) => ({ id: `C${d.id}`, doc_id: d.id, page: 1, heading: "", text: "words" }));
/** The same, with the words the pages print. */
const printed: Chunk[] = Object.entries(JSON.parse(readFileSync("public/docs/boxes.json", "utf8")) as Record<string, string[]>).flatMap(([id, pages]) => pages.map((text, i) => ({ id: `C${id}-${i + 1}`, doc_id: Number(id), page: i + 1, heading: "", text: text.replace(/\s+/g, " ") })));
const keptPrinted = (q: string) => forTheCase(q, printed, documents, TODAY).map((c) => c.doc_id);
const kept = (q: string) => forTheCase(q, chunks, documents, TODAY).map((c) => c.doc_id);
const NEW = 2, OLD = 3;

describe("which version fits the question", () => {
  it.each(["you fixed my oven in march 2025 and it broke again", "a repair from last year, is it covered", "my repair was 14 months ago", "is a door seal you fitted in 2025 covered?", "repaired on 3 March 2025, still under warranty?"])("2025: %s", (q) => { expect(kept(q)).toContain(OLD); expect(kept(q)).not.toContain(NEW); });
  it.each(["how long is the labour warranty", "you fixed it last month and it broke", "a repair from 3 months ago", "I bought my dryer in 2025, how long is a repair covered", "my dishwasher was made in 2019, do you fix it"])("today's: %s", (q) => { expect(kept(q)).toContain(NEW); expect(kept(q)).not.toContain(OLD); });
  it.each(["what changed between the warranty versions", "was the old warranty better than the new one", "a repair from 2023, is it covered"])("all of them: %s", (q) => { expect(kept(q)).toContain(NEW); expect(kept(q)).toContain(OLD); });
  // Third test, row 49: a question that names both versions' own figures needs both.
  it.each(["is it 14 or 30 days to report a fault", "do you decide a claim in 5 or 10 days", "two weeks or 30 days to tell you?", "14 vs 30 days, which one", "is it 14 days or 30 to report a fault", "is it 14 days or is it 30 days", "is it 14 days, or 30 days", "14/30 days to report?", "fourteen or thirty days"])("two figures to choose from, all of them: %s", (q) => { expect(keptPrinted(q)).toContain(NEW); expect(keptPrinted(q)).toContain(OLD); });
  it.each(["the visit took 2 or 3 hours, what do I pay", "can someone come at 8 or 9 am", "is the part $40 or $50", "can someone come in 2 or 3 days", "it broke after 14 days", "my oven has been broken for 2 or 3 weeks, is a repair covered", "my dryer is 5 or 10 years old, what does a repair cost", "i will be away for 7 or 14 days, can i move my visit", "is it 30 or 60 days", "is the warranty one year or two?", "is labour covered for 90 days or a year"])("figures that name no version, or that today's version prints itself: %s", (q) => expect(keptPrinted(q)).not.toContain(OLD));
  it("with a date, the date decides", () => expect(keptPrinted("my repair was in 2025, is it 14 or 30 days")).not.toContain(NEW));
  it("leaves every document without dates in place", () => expect(kept("a repair from 2025")).toEqual(expect.arrayContaining(documents.filter((d) => !d.applies_from && !d.applies_until).map((d) => d.id))));
  it("does not read a price or a model number as a year", () => { expect(datesIn("is it $2025 or 2,025", TODAY)).toEqual([]); expect(datesIn("my model DW-2025 leaks", TODAY)).toEqual([]); });
  it("a set of documents without dates is left alone", () => expect(forTheCase("a repair from 2025", chunks, documents.map(({ applies_from, applies_until, ...d }) => d), TODAY)).toHaveLength(chunks.length));
});

describe("the first line of a passage", () => {
  const label = (id: number) => labelOf(labelled(chunks, documents).find((c) => c.doc_id === id)!);
  it("names the document, the page and the case", () => {
    expect(label(OLD)).toMatch(/version 2.*, page 1\. Only for: repairs completed from 1 January 2025 to 31 December 2025\.$/);
    expect(label(8)).toMatch(/Only for: the DW-400 dishwasher\.$/);
    expect(label(13)).toMatch(/Written for staff\.$/);
  });
  it("is empty for a document that is not on the list", () => expect(labelOf(chunks[0]!)).toBe(""));
});

it("the corpus source says the same cases as the list the page serves, so building the documents again cannot lose them", () => {
  for (const d of documents.filter((x) => x.applies_to)) {
    const file = readFileSync(`corpus/src/${String(d.id).padStart(2, "0")}-${(d as unknown as { slug: string }).slug}.md`, "utf8");
    for (const k of ["applies_to", "applies_from", "applies_until"] as const) if (d[k]) expect(file).toContain(`\n${k}: ${d[k]}\n`);
  }
});

// The independent review of the retest fixes, 2026-12-30 (findings 1 and 2): a missed or misread date left only the wrong year's rules.
describe("dates as people write them", () => {
  const old = (q: string) => { const k = kept(q); expect(k, q).toContain(OLD); expect(k, q).not.toContain(NEW); };
  const current = (q: string) => { const k = kept(q); expect(k, q).toContain(NEW); expect(k, q).not.toContain(OLD); };
  const both = (q: string) => expect(kept(q), q).toEqual(expect.arrayContaining([OLD, NEW]));
  it.each(["I had it repaired in 2025 and it broke again", "is a repair made in March 2025 still covered", "the repair you made last year broke again", "you fitted a new door seal in 2025", "you put in a new pump in march 2025", "I got my oven fixed in 2025", "you changed the pump in 2025, is it covered", "the oven I bought in 2019 you repaired in 2025"])("a repair of 2025: %s", old);
  it.each(["repaired on 2025-03-14", "repaired 14.03.2025", "repaired 14-03-2025", "repaired 14/03/2025", "repaired 14/03/25", "repaired mid-2025", "fixed 03/2025", "repaired a year and a half ago", "repaired eighteen months ago", "fixed 1.5 years ago", "the repair was finished before January 2026", "completed before 1 January 2026", "repaired before 2026"])("2025: %s", old);
  it.each(["repaired half a year ago", "repaired on 14.03.2026", "repaired after 31 December 2025", "completed on or after 1 January 2026", "you fixed it in march and it broke again", "you fixed it last week", "customer since 2025, how long is the warranty on a repair", "I got a new dryer in 2025, how long is a repair covered", "my dryer from 2025, how long is a repair covered", "washing machine and dryer both broken", "my 2000 watt oven broke, is the repair covered"])("today's rules: %s", current);
  it.each(["repaired after 1 March 2025", "you repaired it years ago, is it covered", "you repaired it last summer", "it leaks since 2025, is it covered", "did the warranty change in 2026", "is the previous policy better", "repaired in 2025 and again in 2026"])("both versions when the date does not say which: %s", both);
});
