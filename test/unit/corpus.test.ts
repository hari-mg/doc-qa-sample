import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";

// SPEC section 6 and 3.5: the made-up document set, built from fixed-size page boxes.
const SPEC_PAGES: Record<number, number> = { 1: 6, 2: 4, 3: 3, 4: 3, 5: 3, 6: 3, 7: 2, 8: 8, 9: 8, 10: 8, 11: 3, 12: 4, 13: 3, 14: 2 };
let corpus: Corpus;
beforeAll(async () => { corpus = await loadCorpus(); });

describe("document set", () => {
  it("has the 14 documents of the spec with their page counts (60 pages)", () => {
    expect(Object.fromEntries(corpus.docs.map((d) => [d.id, d.pages]))).toEqual(SPEC_PAGES);
    expect(corpus.pages.size).toBe(60);
  });
  it("every PDF has exactly as many pages as its manifest entry (no overflow onto extra pages)", () => {
    for (const d of corpus.docs) for (let p = 1; p <= d.pages; p++) expect(corpus.pages.has(`d${String(d.id).padStart(2, "0")}:p${p}` as never), `${d.title} page ${p}`).toBe(true);
    for (const d of corpus.docs) expect(corpus.pages.has(`d${String(d.id).padStart(2, "0")}:p${d.pages + 1}` as never), `${d.title} has a page beyond ${d.pages}`).toBe(false);
  });
  it("page N of the PDF shows 'Page N of M' in its footer (printed number = PDF page index)", () => {
    for (const d of corpus.docs) for (let p = 1; p <= d.pages; p++) expect(corpus.pages.get(`d${String(d.id).padStart(2, "0")}:p${p}` as never)).toContain(`Page ${p} of ${d.pages}`);
  });
  it("the text of box N equals the text unpdf extracts from PDF page N (so a page picture matches its page)", () => {
    const boxes = JSON.parse(readFileSync("public/docs/boxes.json", "utf8")) as Record<string, string[]>;
    // The PDF text carries list numbers ("1.") that the page box text does not; strip them from both sides.
    const squash = (s: string) => s.replace(/\s+/g, "").replace(/\d+\.(?!\d)/g, "");
    for (const d of corpus.docs) boxes[String(d.id)]!.forEach((box, i) => {
      expect(squash(corpus.pages.get(`d${String(d.id).padStart(2, "0")}:p${i + 1}` as never) ?? ""), `${d.title} page ${i + 1}`).toBe(squash(box));
    });
  });
  it("marks document 3 as superseded by document 2, and only that one", () => {
    expect(corpus.docs.filter((d) => d.superseded_by !== null).map((d) => [d.id, d.superseded_by])).toEqual([[3, 2]]);
    expect(corpus.pages.get("d03:p1")).toContain("SUPERSEDED");
  });
  it("shows no email address, phone number, web address or contact link (Upwork rule, SPEC 3.3)", () => {
    for (const [ref, text] of corpus.pages) {
      expect(text, ref).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      expect(text, ref).not.toMatch(/\b\d{3}[-. ]\d{3,4}[-. ]\d{4}\b|\(\d{3}\)\s?\d{3}/);
      expect(text, ref).not.toMatch(/https?:\/\/|www\.|mailto:|tel:/i);
    }
  });
  // Third test, row 46 (2026-12-30): the refunds policy promised the labour back after a third failure without saying since when, so a 2025 repair was told yes.
  it("the refunds policy says for which repairs the labour is refunded, each time it promises that", () => {
    const text = corpus.pages.get("d04:p3")!.replace(/\s+/g, " "), promises = [...text.matchAll(/labour charge for a repair|we refund the labour/gi)];
    expect(promises).toHaveLength(2);
    for (const m of promises) expect(text.slice(Math.max(0, m.index - 200), m.index + 120)).toMatch(/on or after 1 January 2026/);
    expect(text).toMatch(/completed in 2025.{0,120}no labour refund/i);
  });
  it("has two audiences: customers and staff", () => {
    expect(new Set(corpus.docs.map((d) => d.audience))).toEqual(new Set(["customers", "staff"]));
    expect(corpus.docs.filter((d) => d.audience === "staff").map((d) => d.id)).toEqual([10, 11, 12, 13, 14]);
  });
  it("names no real company (a small deny list; the independent audit checks the rest)", () => {
    const all = [...corpus.pages.values()].join(" ");
    for (const word of ["Bosch", "Samsung", "Whirlpool", "Siemens", "Miele", "Daikin", "Mitsubishi", ["Ava", "nti"].join(""), ["S", "MU"].join("")]) expect(all).not.toContain(word);
  });
});
