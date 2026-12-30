import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { NotBuilt } from "../../src/errors.ts";
import { readIfBuilt } from "./helpers/built.ts";

// The page view marks the quoted passage on the picture of the real printed page. public/docs/geo.json (written by corpus/build.ts)
// says where every line and word of text sits on the 816 x 1056 picture; public/geo.js turns a quote into rectangles on it.
type Block = { t: "h"; text: string } | { t: "p"; text: string } | { t: "ul" | "ol"; items: string[] } | { t: "table"; rows: string[][] };
type Geo = Record<string, number[][][][]>;
type Lib = { lineText(cells: string[], names: Set<string>): string; properNouns(pages: Record<string, Block[][]>): Set<string>; quoteLines(blocks: Block[], quote: string): string[][] | null; findRange(text: string, quote: string): [number, number] | null; unitsOf(blocks: Block[]): string[]; markRects(blocks: Block[], geo: number[][][], quote: string): { x: number; y: number; w: number; h: number }[] };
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
  // Control room, design step: a quote from a table ran together as one sentence ("Labour (our work) 12 months From the date ... Parts fitted by ...").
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

describe("a quoted table row as one line of text (lineText, properNouns)", () => {
  it("lowers the first letter of a later cell that only starts with a capital because it opens a table cell", async () => {
    const { lineText, properNouns } = await lib();
    const names = properNouns(blocksOf());
    expect(lineText(["Labour (our work)", "12 months", "From the date the repair is completed"], names)).toBe("Labour (our work): 12 months, from the date the repair is completed");
  });
  it("keeps names, acronyms and numbers as printed", async () => {
    const { lineText } = await lib();
    const names = new Set(["Brightnook", "Monday"]);
    expect(lineText(["Visit", "Brightnook van", "Monday to Friday", "DW-400 only", "24 months"], names)).toBe("Visit: Brightnook van, Monday to Friday, DW-400 only, 24 months");
  });
  it("never changes a word, only a capital: for every row of every table the lowered line equals the printed cells ignoring case", async () => {
    const { lineText, properNouns } = await lib();
    const pages = blocksOf(), names = properNouns(pages);
    let rows = 0;
    for (const doc of Object.values(pages)) for (const page of doc) for (const b of page) if (b.t === "table") for (const row of b.rows) {
      const cells = row.filter((c) => c.trim() !== "");
      if (cells.length < 2) continue;
      rows++;
      const line = lineText(cells, names);
      expect(line.toLowerCase().replace(/[:,]/g, "").replace(/\s+/g, " ")).toBe(cells.join(" ").toLowerCase().replace(/[:,]/g, "").replace(/\s+/g, " "));
      // no later cell may still open with a capital that is only there because it opens a cell
      for (const c of cells.slice(1)) { const w = /^[A-Z][a-z'-]*/.exec(c)?.[0]; if (w && !names.has(w) && /^[A-Z][a-z'-]*$/.test(w)) expect(line, `${w} should be lowered in: ${line}`).not.toContain(`, ${c}`); }
    }
    expect(rows).toBeGreaterThan(50);
  });
  it("finds Brightnook and the days of the week as names in the documents", async () => {
    const { properNouns } = await lib();
    const names = properNouns(blocksOf());
    expect(names.has("Brightnook")).toBe(true);
    expect(names.has("Monday") || names.has("Friday")).toBe(true);
    expect(names.has("From")).toBe(false);
  });
});
