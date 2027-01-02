import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { EXAMPLE_GROUPS } from "../../src/examples.ts";
import { NotBuilt } from "../../src/errors.ts";
import { readIfBuilt } from "./helpers/built.ts";

// The page view marks the quoted passage on the picture of the real printed page. public/docs/geo.json (written by corpus/build.ts)
// says where every line and word of text sits on the 816 x 1056 picture; public/geo.js turns a quote into rectangles on it.
type Block = { t: "h"; text: string } | { t: "p"; text: string } | { t: "ul" | "ol"; items: string[] } | { t: "table"; rows: string[][]; head?: boolean };
type Geo = Record<string, number[][][][]>;
type Lib = { nearLine(blocks: Block[], question: string, all: Record<string, Block[][]>): string[] | null; quoteLines(blocks: Block[], quote: string): string[][] | null; findRange(text: string, quote: string): [number, number] | null; wholeRange(text: string, quote: string): [number, number] | null; unitsOf(blocks: Block[]): string[]; markRects(blocks: Block[], geo: number[][][], quote: string): { x: number; y: number; w: number; h: number }[] };
async function lib(): Promise<Lib> {
  if (!existsSync("public/geo.js")) throw new NotBuilt("public/geo.js is not written yet");
  const file = "../../public/geo.js"; // a plain browser module with no type file: imported by a variable path so the type checker does not look for one
  return (await import(file)) as unknown as Lib;
}
const blocksOf = () => JSON.parse(readIfBuilt("public/docs/pages.json")) as Record<string, Block[][]>;
const geoOf = () => JSON.parse(readIfBuilt("public/docs/geo.json")) as Geo;

describe("geometry of the printed pages (public/docs/geo.json)", () => {
  it("has, for every page, one entry per text unit of pages.json, in the same order", async () => {
    const { unitsOf } = await lib();
    const blocks = blocksOf(), geo = geoOf();
    for (const doc of Object.keys(blocks)) {
      expect(geo[doc]?.length, `doc ${doc} pages`).toBe(blocks[doc]!.length);
      blocks[doc]!.forEach((page, i) => expect(geo[doc]![i]!.length, `doc ${doc} page ${i + 1}`).toBe(unitsOf(page).length));
    }
  });
  it("puts every line inside the 816 x 1056 page picture, with a sensible height, and every word inside its line", () => {
    const geo = geoOf();
    for (const doc of Object.keys(geo)) geo[doc]!.forEach((page, i) => page.forEach((unit) => unit.forEach((line) => {
      const [, x, y, w, h, ...words] = line as number[];
      const where = `doc ${doc} page ${i + 1} line at ${x},${y}`;
      expect(x! >= 0 && y! >= 0 && x! + w! <= 816 && y! + h! <= 1056, where).toBe(true);
      expect(h!, where).toBeGreaterThanOrEqual(8);
      expect(h!, where).toBeLessThanOrEqual(60);
      expect(words.length % 3, where).toBe(0);
      for (let k = 0; k < words.length; k += 3) { expect(words[k + 1]!, where).toBeGreaterThanOrEqual(-1); expect(words[k + 2]!, where).toBeLessThanOrEqual(w! + 1); }
    })));
  });
  it("lets an empty table cell have no lines, and nothing else", () => {
    const blocks = blocksOf(), geo = geoOf();
    for (const doc of Object.keys(blocks)) blocks[doc]!.forEach((page, i) => {
      const texts = page.flatMap((b) => ("items" in b ? b.items : "rows" in b ? b.rows.flat() : [b.text]));
      geo[doc]![i]!.forEach((unit, k) => { if (unit.length === 0) expect(texts[k], `doc ${doc} page ${i + 1} unit ${k}`).toBe(""); });
    });
  });
});

describe("markRects: a quote becomes rectangles on the page picture", () => {
  it("finds a quote that runs across words with other spacing, and falls back to the first words", async () => {
    const { findRange } = await lib();
    expect(findRange("A Quote is valid for 30 days. Next.", "A Quote   is valid for 30 days.")).toEqual([0, 29]);
    expect(findRange("alpha beta gamma delta", "alpha beta gamma nonsense words")).toEqual([0, 16]);
    expect(findRange("alpha beta", "")).toBeNull();
    expect(findRange("alpha beta", "zzz yyy xxx")).toBeNull();
  });
  it("marks one rectangle per marked line, covering only the words of the quote", async () => {
    const { markRects } = await lib();
    // one paragraph, two lines: "one two three" at y 100 and "four five six" at y 120; words are 40 px wide with a 10 px gap
    const blocks: Block[] = [{ t: "p", text: "one two three four five six" }];
    const geo = [[[0, 80, 100, 140, 16, 0, 0, 40, 4, 50, 90, 8, 100, 140], [14, 80, 120, 140, 16, 14, 0, 40, 19, 50, 90, 24, 100, 140]]];
    const r = markRects(blocks, geo as unknown as number[][][], "three four five");
    expect(r).toHaveLength(2);
    expect(r[0]!.y).toBeLessThanOrEqual(100); expect(r[0]!.y + r[0]!.h).toBeGreaterThanOrEqual(116);
    expect(r[0]!.x).toBeGreaterThanOrEqual(80 + 100 - 4); // starts at "three" (offset 100), a few px of padding allowed
    expect(r[1]!.x).toBeLessThanOrEqual(80 + 0); // second line starts at "four" (offset 0)
    expect(r[1]!.x + r[1]!.w).toBeLessThanOrEqual(80 + 90 + 4 + 40); // and stops after "five" (right edge 90), not at the end of the line
  });
  it("says when a marked line starts after other words, so the dark bar is not drawn over them", async () => {
    const { markRects } = await lib();
    const blocks = blocksOf(), geo = geoOf();
    // The first source of the first example: on the page it follows "How long is the warranty on a repair?" on the same line.
    const faq = markRects(blocks["7"]![1]!, geo["7"]![1]!, "For repairs completed in 2026 or later, 12 months on labour and 24 months on parts.") as { mid?: true }[];
    expect(faq.map((r) => r.mid === true)).toEqual([true, false, false]);
    for (const [doc, page, quote] of [["2", 1, "Labour (our work): 12 months"], ["7", 1, "Which areas do you cover?"]] as const) for (const r of markRects(blocks[doc]![page - 1]!, geo[doc]![page - 1]!, quote)) expect(r).not.toHaveProperty("mid");
  });
  it("marks a table row as one wide band, not a rectangle per cell", async () => {
    const { markRects } = await lib();
    const blocks: Block[] = [{ t: "table", rows: [["Item", "Price"], ["Standard call-out", "$89"]] }];
    const cell = (s: number, x: number, y: number, w: number) => [[s, x, y, w, 16, 0, 0, w]];
    const geo = [cell(0, 80, 100, 60), cell(0, 300, 100, 60), cell(0, 80, 130, 120), cell(0, 300, 130, 30)];
    const r = markRects(blocks, geo as unknown as number[][][], "Standard call-out $89");
    expect(r).toHaveLength(1);
    expect(r[0]!.x).toBeLessThanOrEqual(80); expect(r[0]!.x + r[0]!.w).toBeGreaterThanOrEqual(330);
  });
  it("marks the real quotes of the real pages, inside the picture", async () => {
    const { markRects } = await lib();
    const blocks = blocksOf(), geo = geoOf();
    const cases: [string, number, string][] = [["5", 1, "Standard call-out"], ["1", 3, "A Quote is valid for 30 days."], ["7", 1, "Which areas do you cover?"], ["2", 1, "Labour (our work)"]];
    for (const [doc, page, quote] of cases) {
      const rects = markRects(blocks[doc]![page - 1]!, geo[doc]![page - 1]!, quote);
      expect(rects.length, `${doc}:${page} ${quote}`).toBeGreaterThanOrEqual(1);
      for (const r of rects) expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 816 && r.y + r.h <= 1056 && r.w > 20 && r.h > 8, JSON.stringify(r)).toBe(true);
    }
  });
  it("marks nothing when the quote is not on the page", async () => {
    const { markRects } = await lib();
    const blocks = blocksOf(), geo = geoOf();
    expect(markRects(blocks["5"]![0]!, geo["5"]![0]!, "completely absent words here")).toEqual([]);
  });
});

describe("quoteLines: the quote as the page prints it, one line per table row and one per paragraph", () => {
  // Design review, design step: a quote from a table ran together as one sentence ("Labour (our work) 12 months From the date ... Parts fitted by ...").
  it("splits a quote that spans two table rows into two lines of cells", async () => {
    const { quoteLines } = await lib();
    const blocks: Block[] = [{ t: "table", rows: [["What", "How long", "Notes"], ["Labour (our work)", "12 months", "From the date the repair is completed"], ["Parts fitted by Brightnook", "24 months", "From the date the repair is completed"]] }];
    expect(quoteLines(blocks, "Labour (our work) 12 months From the date the repair is completed Parts fitted by Brightnook 24 months")).toEqual([
      ["Labour (our work)", "12 months", "From the date the repair is completed"],
      ["Parts fitted by Brightnook", "24 months"],
    ]);
  });
  it("keeps a sentence of a paragraph as one line, cut to the quoted words only", async () => {
    const { quoteLines } = await lib();
    const blocks: Block[] = [{ t: "h", text: "6. Quotes" }, { t: "p", text: "After a Visit we send a Quote. A Quote is valid for 30 days. Work starts once you approve it." }];
    expect(quoteLines(blocks, "A Quote is valid for 30 days.")).toEqual([["A Quote is valid for 30 days."]]);
  });
  it("gives one line per paragraph when a quote crosses a paragraph boundary", async () => {
    const { quoteLines } = await lib();
    const blocks: Block[] = [{ t: "p", text: "First paragraph ends here." }, { t: "p", text: "Second paragraph starts here." }];
    expect(quoteLines(blocks, "ends here. Second paragraph starts")).toEqual([["ends here."], ["Second paragraph starts"]]);
  });
  it("returns null when the quote is not on the page, so the caller shows the quote as it was given", async () => {
    const { quoteLines } = await lib();
    expect(quoteLines([{ t: "p", text: "Nothing to see." }], "completely absent words here")).toBeNull();
  });
  it("for the real featured answer the first source is two rows of the warranty table", async () => {
    const { quoteLines } = await lib();
    const blocks = blocksOf();
    const lines = quoteLines(blocks["2"]![0]!, "Labour (our work) 12 months From the date the repair is completed Parts fitted by Brightnook 24 months");
    expect(lines).not.toBeNull();
    expect(lines!.length).toBe(2);
    expect(lines![0]!.length).toBeGreaterThanOrEqual(2);
  });
});

describe("the line of a page that says why it is near a question (nearLine)", () => {
  it("picks the sentence or the table row that shares the rare words, as it is printed", async () => {
    const { nearLine } = await lib(), all = blocksOf();
    expect(nearLine(all["2"]![0]!, "How long is the labour covered?", all)![0]).toMatch(/^Labour/);
    const rating = nearLine(all["8"]![1]!, "What is the energy efficiency rating of the DW-400?", all);
    expect(rating!.join(" ")).toMatch(/DW-?400|energy/i);
  });
  it("gives nothing when no word of the question stands on the page", async () => {
    const { nearLine } = await lib(), all = blocksOf();
    expect(nearLine(all["2"]![0]!, "zebra xylophone", all)).toBeNull();
  });
});

// A source is the proof, so the page never shows a part of a quote in its place (screens round, 2026-12-31).
describe("every quote we have recorded", () => {
  type Quote = { doc_id: number; page: number; quote: string };
  const found = new Map<string, Quote>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const q = v as Partial<Quote>;
      if (typeof q.quote === "string" && q.doc_id && q.page) found.set(`${q.doc_id}:${q.page}:${q.quote}`, q as Quote);
      Object.values(v).forEach(walk);
    }
  };
  const dir = (d: string): void => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) dir(`${d}/${e.name}`); else if (e.name.endsWith(".json")) walk(JSON.parse(readFileSync(`${d}/${e.name}`, "utf8"))); } };
  ["public/results", "docs/release", "results", "test/fixtures"].forEach(dir);
  walk(EXAMPLE_GROUPS);
  /** A sentence of the price list that was made clearer on 31 December 2026 (docs/what-broke.md, item 18). The answers recorded before it stay as they were given, and their file says so. */
  const RETIRED = "5:1:If you approve the repair on the day, the standard call-out fee is credited toward the repair.";
  it("the one retired sentence is quoted only in records made before it changed, and the files beside them say so", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : e.name.endsWith(".json") ? [`${d}/${e.name}`] : []));
    const holding = [...files("public/results"), ...files("docs/release")].filter((f) => readFileSync(f, "utf8").includes(`"quote": "${RETIRED.slice(4)}`) || readFileSync(f, "utf8").includes(`"quote":"${RETIRED.slice(4)}`));
    expect(holding.sort()).toEqual(["docs/release/claude-sonnet-run1/ledger.json", "docs/release/claude-sonnet/ledger.json", "docs/release/new-questions.json"]);
    expect(readFileSync("docs/release/new-questions.json", "utf8")).toContain("quotes of it here show the older wording"); expect(readFileSync("docs/release/README.md", "utf8")).toContain("quotes in runs made before then show the older wording");
    expect(readFileSync("src/examples.ts", "utf8")).not.toContain("credited toward the repair");
  });
  /** Letters and figures only, without a numbered list's own numbers: the page draws those itself. */
  const bare = (t: string) => t.replace(/(?<=[.:;!?]\s+)\d{1,2}\.(?=\s)/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

  it("is found whole on its page: what the source shows is the whole quote, and the mark covers all of it", async () => {
    const { findRange, quoteLines, unitsOf } = await lib();
    const blocks = blocksOf();
    expect(found.size, "recorded quotes").toBeGreaterThan(150);
    const cut: string[] = [];
    for (const { doc_id, page, quote } of [...found].filter(([key]) => key !== RETIRED).map(([, q]) => q)) {
      const on = blocks[String(doc_id)]![page - 1]!, text = unitsOf(on).join(" "), range = findRange(text, quote), lines = quoteLines(on, quote);
      if (!range || bare(text.slice(...range)) !== bare(quote) || !lines || bare(lines.flat().join(" ")) !== bare(quote)) cut.push(`${doc_id}:${page} ${quote}`);
    }
    expect(cut).toEqual([]);
  });
  it("matches a hyphen with or without a space after it, either way round", async () => {
    const { findRange } = await lib();
    expect(findRange("you are not at home (no-show) The fee", "not at home (no- show) The fee")).toEqual([8, 37]);
    expect(findRange("you are not at home (no- show) The fee", "not at home (no-show) The fee")).toEqual([8, 38]);
    expect(findRange("fridge-freezers and fridge- and freezer- parts", "fridge- freezers and fridge- and freezer- parts")).toEqual([0, 46]);
  });
  it("is left as it was given when only a part of it is on the page", async () => {
    const { quoteLines, wholeRange } = await lib();
    const on: Block[] = [{ t: "p", text: "alpha beta gamma delta" }];
    expect(quoteLines(on, "alpha beta gamma nonsense words")).toBeNull();
    expect(wholeRange("alpha beta gamma delta", "alpha beta gamma nonsense words")).toBeNull();
    expect(wholeRange("alpha beta gamma delta", "Beta gamma")).toEqual([6, 16]);
  });
});
