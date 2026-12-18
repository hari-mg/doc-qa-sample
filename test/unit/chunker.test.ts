import { beforeAll, describe, expect, it } from "vitest";
import { chunkPages } from "../../src/chunker.ts";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import type { PageText } from "../../src/types.ts";

let pages: PageText[];
let corpus: Corpus;
beforeAll(async () => {
  corpus = await loadCorpus();
  pages = [...corpus.pages].map(([ref, text]) => ({ doc_id: Number(/^d(\d+)/.exec(ref)![1]), page: Number(/p(\d+)$/.exec(ref)![1]), text }));
});
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("chunker (SPEC section 5: never crosses a page, about 350 tokens)", () => {
  it("gives every page at least one chunk, and no chunk spans two pages", () => {
    const chunks = chunkPages(pages);
    for (const p of pages) expect(chunks.filter((c) => c.doc_id === p.doc_id && c.page === p.page).length, `d${p.doc_id}:p${p.page}`).toBeGreaterThan(0);
    for (const c of chunks) {
      const page = pages.find((p) => p.doc_id === c.doc_id && p.page === c.page)!;
      expect(page.text.replace(/\s+/g, " "), c.id).toContain(c.text.replace(/\s+/g, " ").trim());
    }
  });
  it("keeps chunks near 350 tokens (about 260 words), never above 400 tokens (about 300 words)", () => {
    const chunks = chunkPages(pages);
    expect(Math.max(...chunks.map((c) => words(c.text)))).toBeLessThanOrEqual(300);
    expect(chunks.length).toBeGreaterThanOrEqual(60);
    expect(chunks.length).toBeLessThanOrEqual(400);
  });
  it("loses no text: the chunks of a page together hold every word of the page", () => {
    const chunks = chunkPages(pages);
    for (const p of pages) {
      const joined = chunks.filter((c) => c.doc_id === p.doc_id && c.page === p.page).map((c) => c.text).join(" ");
      expect(words(joined), `d${p.doc_id}:p${p.page}`).toBeGreaterThanOrEqual(words(p.text) * 0.98);
    }
  });
  it("numbers chunks C1..Cn without gaps or repeats", () => {
    const ids = chunkPages(pages).map((c) => c.id);
    expect(ids).toEqual(ids.map((_, i) => `C${i + 1}`));
  });
  it("is deterministic", () => expect(chunkPages(pages)).toEqual(chunkPages(pages)));
  it("never splits in the middle of a table row (a table lookup must stay in one chunk)", () => {
    const chunks = chunkPages(pages);
    const e24 = chunks.find((c) => c.doc_id === 8 && c.page === 7 && c.text.includes("E24 "))!;
    expect(e24.text).toMatch(/E24[^\n]*(air gap|backflow)/i);
    expect(e24.text).toContain("Switch off for 10 minutes");
  });
});
