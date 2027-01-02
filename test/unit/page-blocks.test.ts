import { describe, expect, it } from "vitest";
import { readIfBuilt } from "./helpers/built.ts";

// The page view shows each page with its structure, as a reader's source view would: headings, paragraphs, lists and tables, without the
// running header and footer that sit on every printed page (design review, 2026-12-13: the text ran together and the header leaked in).
type Block = { t: "h"; level: number; text: string } | { t: "p"; text: string } | { t: "ul" | "ol"; items: string[] } | { t: "table"; rows: string[][]; head: boolean };
type Manifest = { id: number; title: string; superseded_by: number | null; pages: number }[];
const load = () => ({
  blocks: JSON.parse(readIfBuilt("public/docs/pages.json")) as Record<string, Block[][]>,
  boxes: JSON.parse(readIfBuilt("public/docs/boxes.json")) as Record<string, string[]>,
  manifest: JSON.parse(readIfBuilt("public/docs/manifest.json")) as Manifest,
});
const textOf = (b: Block): string => ("text" in b ? b.text : "items" in b ? b.items.join(" ") : b.rows.map((r) => r.join(" ")).join(" "));
const squash = (s: string) => s.replace(/\s+/g, "");

describe("page blocks for the page view (public/docs/pages.json)", () => {
  it("has every page of every document, as the manifest says", () => {
    const { blocks, manifest } = load();
    for (const d of manifest) expect(blocks[String(d.id)]?.length, d.title).toBe(d.pages);
  });
  it("leaves out the running header and the footer of every page", () => {
    const { blocks, manifest } = load();
    for (const d of manifest) blocks[String(d.id)]!.forEach((page, i) => {
      const all = page.map(textOf).join(" ");
      expect(all.toUpperCase().startsWith("BRIGHTNOOK HOME SERVICES "), `${d.title} page ${i + 1} starts with the running header`).toBe(false);
      expect(all, `${d.title} page ${i + 1} carries its footer`).not.toMatch(new RegExp(`Page ${i + 1} of ${d.pages}\\s*$`));
    });
  });
  it("loses nothing else: the blocks together are exactly the page text between the header and the footer", () => {
    const { blocks, boxes, manifest } = load();
    for (const d of manifest) blocks[String(d.id)]!.forEach((page, i) => {
      const box = squash(boxes[String(d.id)]![i]!);
      const head = squash("Brightnook Home Services").length, foot = squash(`${d.title}${d.superseded_by ? " (superseded)" : ""}Page ${i + 1} of ${d.pages}`).length;
      expect(squash(page.map(textOf).join(" ")), `${d.title} page ${i + 1}`).toBe(box.slice(head, box.length - foot));
    });
  });
  it("keeps the headings as headings and the paragraphs apart (page 3 of the service terms)", () => {
    const { blocks } = load();
    const p3 = blocks["1"]![2]!;
    expect(p3.filter((b) => b.t === "h").map(textOf).join("|")).toMatch(/6\. Quotes and approval.*7\. Parts/);
    expect(p3.filter((b) => b.t === "p").length, "paragraphs").toBeGreaterThanOrEqual(2);
    expect(p3.some((b) => b.t === "p" && textOf(b).includes("A Quote is valid for 30 days.")), "the quote sits in a paragraph of its own page").toBe(true);
  });
});
