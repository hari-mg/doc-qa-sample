// A figure under the wrong column of a table (question M11, 2026-12-30): "labour 6 months, parts 30 days" for a row that prints 30 days, then 6 months.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPrompt } from "../../src/answer.ts";
import { findChunks } from "../../src/retrieval.ts";
import { rowsOf, wrongColumn } from "../../src/tables.ts";
import { verifyAnswer } from "../../src/verify.ts";
import type { Chunk } from "../../src/types.ts";

const PAGE = "This version, version 2, is the one that applies. Version history Version Applies to repairs completed Labour Parts 1 Before 1 January 2025 30 days 6 months 2 (this policy) 1 January 2025 to 31 December 2025 90 days 12 months 3 1 January 2026 onward 12 months 24 months Which version applies to my repair? Look at the completion date.";
const ROW = "1 Before 1 January 2025 30 days 6 months", TODAY = new Date("2026-12-30T00:00:00Z");
const chunk = (text: string): Chunk => ({ id: "C15", doc_id: 3, page: 3, heading: "Version history", text });

const wrong = (said: string, ...quotes: string[]) => wrongColumn(said, quotes.map((quote) => ({ quote, pageText: PAGE })));

describe("rows of a table with their column names", () => {
  it("reads every row of the version history", () => {
    expect(rowsOf(PAGE).map((r) => [r.name, r.cells.map((c) => `${c.column} ${c.value}`).join(", ")])).toEqual([
      ["1 Before 1 January 2025", "Labour 30 days, Parts 6 months"],
      ["2 (this policy) 1 January 2025 to 31 December 2025", "Labour 90 days, Parts 12 months"],
      ["3 1 January 2026 onward", "Labour 12 months, Parts 24 months"],
    ]);
  });
  it("reads prices side by side", () => {
    expect(rowsOf("Fees for each visit Home Business 1 Weekday visit $89 $129 2 Saturday visit $119 $1,159").map((r) => r.cells.map((c) => `${c.column} ${c.value}`).join(", "))).toEqual(["Home $89, Business $129", "Home $119, Business $1,159"]);
  });
  it.each(["Visit Home Business Weekday visit $89 $129", "We come within 5 days 2 hours at most.", "A repair takes 2 days 3 weeks after that.", "Parts 12 months. Labour 90 days."])("guesses nothing from: %s", (t) => expect(rowsOf(t)).toEqual([]));
});

describe("a figure under the wrong column", () => {
  it.each([
    'For version 1, the labour warranty is "6 months" and the parts warranty is "30 days".',
    'Version 1 provides "30 days" for parts and "6 months" for labour.',
    "Labour is covered for 6 months.",
    "The parts we fitted had 30 days.",
  ])("is refused: %s", (said) => expect(wrong(said, ROW)).toContain("Labour 30 days, Parts 6 months"));
  it.each([
    'For version 1, the labour warranty is "30 days" and the parts warranty is "6 months".',
    'It provides "6 months" for parts and "30 days" for labour.',
    "Version 1 gives 30 days for labour, 6 months for parts.",
    "Version 1 gives labour and parts 30 days and 6 months.",
    "Our work was covered for 30 days.",
  ])("a right one passes: %s", (said) => expect(wrong(said, ROW)).toBeNull());
  it("only the row that is quoted counts", () => expect(wrong("Labour is covered for 12 months.", "3 1 January 2026 onward 12 months 24 months")).toBeNull());
  it("a quote that stops half way through the row is still that row", () => expect(wrong("The parts warranty is 30 days.", "Before 1 January 2025 30 days")).toContain("Parts 6 months"));

  // An independent review, 2026-12-30: right answers that were refused, and swaps that passed.
  const R25 = "2 (this policy) 1 January 2025 to 31 December 2025 90 days 12 months", R26 = "3 1 January 2026 onward 12 months 24 months";
  it("two versions side by side: each figure may belong to either row that is quoted", () => {
    const both = "For repairs completed in 2025, labour is covered for 90 days and parts for 12 months. For repairs from 1 January 2026, labour is covered for 12 months and parts for 24 months.";
    expect(wrong(both, R25, R26)).toBeNull();
    expect(wrongColumn(both, [{ quote: R25, pageText: PAGE }, { quote: "Labour (our work) 12 months", pageText: "Labour (our work) 12 months Parts fitted by Brightnook 24 months" }, { quote: "Parts fitted by Brightnook 24 months", pageText: "Labour (our work) 12 months Parts fitted by Brightnook 24 months" }])).toBeNull();
  });
  it("a quote longer than the row it needs", () => {
    expect(wrong("Labour is covered for 90 days and parts for 12 months.", PAGE.slice(PAGE.indexOf("Version Applies"), PAGE.indexOf(" Which version")))).toBeNull();
    expect(wrong("Labour is covered for 12 months and parts for 24 months.", `${R25} ${R26}`)).toBeNull();
  });
  it.each(["No, the labour cover was not 6 months but 30 days.", "No, labour was not covered for 6 months. Labour was covered for 30 days.", "After 30 days only the parts were still covered, for 6 months in total.", "During the first 30 days parts are covered too.", "Within 6 months of the repair you pay only for the labour.", "A repair finished 6 months ago has no labour cover left.", "For the first 30 days parts are covered.", "Your repair is over 30 days old so only the parts are still covered.", "Once 30 days have passed only parts are covered, up to 6 months.", "With 30 days gone only the parts are covered.", "It is past 30 days so only parts are covered.", "Only parts are covered now because the 30 days are up.", "Up to 6 months you pay only the labour.", "You have 30 days to tell us, and parts are on us."])("a denial or a sequence is left alone: %s", (said) => expect(wrong(said, ROW)).toBeNull());
  it.each(["You had a 6-month labour warranty.", "Labour was covered for six months.", "The labor warranty was 6 months.", "Labour was covered for 6 months with parts covered for 30 days.", "Labour 6 months\nParts 30 days", "Labour is covered for 6 months after the repair and parts for 30 days after it.", "The warranty is 6 months for labour.", "Labour: 6 months.", "Labour cover lasted 6 months.", "You had 30 days on parts.", "The labour warranty period was 6 months."])("the same swap in other words: %s", (said) => expect(wrong(said, ROW)).not.toBeNull());
  it("one figure for both names, a longer time, and a time for one of them later", () => {
    expect(wrong("Yes, labour and parts are covered for the full 12 months.", R26)).toBeNull();
    expect(wrong("Both parts and labour are covered for 12 months.", R26)).toBeNull();
    expect(wrong("Labour and parts are covered for 90 days, then parts only up to 12 months.", R25)).toBeNull();
    expect(wrong("Parts are covered 12 months longer.", R26)).toBeNull();
    expect(wrong("Labour & parts: 12 months.", R26)).toBeNull();
  });
  it("a year is twelve months", () => { expect(wrong("Labour was covered for 1 year.", R25)).not.toBeNull(); expect(wrong("Labour is covered for a year and parts for two years.", R26)).toBeNull(); });

  it("the check drops the point and says why", () => {
    const answer = (text: string) => verifyAnswer({ status: "answered", parts: [{ text, citations: [{ chunk_id: "C15", quote: ROW }] }] }, [chunk(PAGE)], [{ doc_id: 3, page: 3, text: PAGE }], "repair finished in nov 2024 what cover did that have");
    const bad = answer('For version 1, the labour warranty is "6 months" and the parts warranty is "30 days".');
    expect(bad.status).toBe("unchecked");
    expect(bad.problems[0]!.why).toContain("wrong column");
    expect(answer('For version 1, the labour warranty is "30 days" and the parts warranty is "6 months".').status).toBe("answered");
  });
});

it("the two warranty policies print the table as this test does", () => {
  for (const f of ["02-warranty-policy-v3", "03-warranty-policy-v2"]) expect(readFileSync(`corpus/src/${f}.md`, "utf8")).toContain("| Version | Applies to repairs completed | Labour | Parts |");
});

describe("no right answer is refused, however it is worded", () => {
  const RIGHT = ["Labour is covered for {l} and parts for {p}.","Labour is covered for {l}, and the parts we fit for {p}.","Parts are covered for {p}, labour for {l}.","The warranty is {l} on labour and {p} on parts.","You get {l} for labour and {p} for parts.","Our work is covered for {l}; the parts fitted are covered for {p}.","Labour cover ends after {l}; parts cover runs on until {p}.","After {l}, labour is no longer covered, but parts are, up to {p}.","If the parts fail within {p}, we replace them; labour is free for {l}.","The parts themselves are covered for {p}, but you pay the labour after {l}.","Labour: {l}. Parts: {p}.","Labour {l}, parts {p}.","- Labour: {l}\n- Parts: {p}","{l} (labour) and {p} (parts).","Labour and parts are covered for {l} and {p}.","Labour and parts are covered for {l}, after which only parts are covered.","For the first {l} both labour and parts are covered; then parts only, up to {p}.","Once the {l} for labour are over, parts stay covered until {p} from the repair.","Your {l} labour warranty is over, but the {p} parts warranty still holds.","The labour warranty ({l}) and the parts warranty ({p}) both start on the day of the repair.","Parts carry a {p} warranty and labour a {l} one.","No, labour is only covered for {l}. The part is covered for {p}.","Labour isn't covered for {p}, only parts are.","Within {l} you pay nothing for labour or parts.","Parts are covered for {p} from the day of the repair, which is longer than labour at {l}.","The warranty covers labour for {l} and parts for {p}.","We cover the labour for {l} and the parts for {p}.","You have {l} of labour cover and {p} of parts cover.","It is {l} for labour, not {p}, which is for parts.","Labour is covered {l}, whereas parts are covered {p}.","Because {l} have passed, only parts are covered.","Your repair was {l} ago, so labour is out but parts are in."];
  const WAYS: Record<string, string[]> = { "12 months": ["12 months", "twelve months", "one year"], "24 months": ["24 months", "two years"], "6 months": ["6 months", "six months"] };
  it.each(RIGHT)("%s", (shape) => {
    const rows = rowsOf(PAGE), text = PAGE.replace(/\s+/g, " ").trim();
    expect(rows).toHaveLength(3);
    for (const r of rows) for (const quoted of [[r], rows]) {
      const [labour, parts] = [r.cells.find((c) => c.column === "Labour")!.value, r.cells.find((c) => c.column === "Parts")!.value];
      for (const l of WAYS[labour] ?? [labour]) for (const p of WAYS[parts] ?? [parts]) {
        const said = shape.replaceAll("{l}", l).replaceAll("{p}", p);
        expect(wrong(said, ...quoted.map((q) => text.slice(q.from, q.to).trim())), said).toBeNull();
      }
    }
  });
});
