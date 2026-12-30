// Builds the made-up document set: Markdown pages -> fixed-size page boxes (HTML) -> PDFs.
// One box per printed page, so PDF page N and the box N come from the same element (SPEC 3.5).
// Usage: node corpus/build.ts [--src corpus/src] [--out public/docs] [--html corpus/build] [--check-only]
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderMarkdown } from "./md.ts";
import { COMPANY, loadCorpus, type DocMeta } from "./format.ts";

const arg = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? dflt) : dflt;
};
const SRC = resolve(arg("--src", "corpus/src"));
const OUT = resolve(arg("--out", "public/docs"));
const HTML_OUT = resolve(arg("--html", "corpus/build"));
const PICTURES_ONLY = process.argv.includes("--pictures-only"); // only the page pictures, leaving the PDFs and manifest byte for byte as they are
const CHECK_ONLY = process.argv.includes("--check-only");
const GEO_ONLY = process.argv.includes("--geo-only"); // only public/docs/geo.json (where each line of text sits on the page picture), leaving pictures, PDFs and manifest as they are

const CSS = `
@page { size: 8.5in 11in; margin: 0 }
* { box-sizing: border-box }
html, body { margin: 0; padding: 0; background: #fff }
body { font: 10.5pt/1.42 Helvetica, Arial, sans-serif; color: #1c2430 }
.page { width: 8.5in; height: 11in; padding: 0.7in 0.8in 0.5in; display: flex; flex-direction: column; break-after: page; overflow: hidden; position: relative }
.page:last-child { break-after: auto }
.head { font-size: 8.5pt; letter-spacing: .08em; text-transform: uppercase; color: #6b7686; border-bottom: 2px solid #e1893b; padding-bottom: 6px; margin-bottom: 14px }
.body { flex: 1; overflow: hidden }
.two-column .content { column-count: 2; column-gap: 0.35in; column-fill: auto; height: 100% }
.foot { font-size: 8.5pt; color: #6b7686; border-top: 1px solid #d5dae1; padding-top: 6px; margin-top: 8px; display: flex; justify-content: space-between }
h1 { font-size: 20pt; margin: 0 0 10px; color: #1f3b57 } h2 { font-size: 13pt; margin: 14px 0 5px; color: #1f3b57 } h3 { font-size: 11pt; margin: 10px 0 4px }
p { margin: 0 0 7px } ul, ol { margin: 0 0 8px; padding-left: 20px } li { margin-bottom: 2px }
table { border-collapse: collapse; width: 100%; margin: 4px 0 10px; font-size: 9.5pt; break-inside: avoid } th, td { border: 1px solid #c9d0d9; padding: 3px 6px; text-align: left; vertical-align: top } th { background: #eef2f6 }
aside { border-left: 4px solid #e1893b; background: #fdf4ea; padding: 6px 10px; margin: 6px 0 10px }
`;

function pageBox(d: DocMeta, n: number, md: string): string {
  return `<section class="page ${d.layout}" data-doc="${d.id}" data-page="${n}">
<div class="head">${COMPANY}</div><div class="body"><div class="content">${renderMarkdown(md)}</div></div>
<div class="foot"><span>${d.title}${d.supersededBy ? " (superseded)" : ""}</span><span>Page ${n} of ${d.pages.length}</span></div></section>`;
}
const docHtml = (d: DocMeta): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${d.title}</title><style>${CSS}</style></head><body>${d.pages.map((p, i) => pageBox(d, i + 1, p)).join("\n")}</body></html>`;

async function main(): Promise<void> {
  // Browsers live inside this repo (installed with PLAYWRIGHT_BROWSERS_PATH=0), nothing system-wide.
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= "0";
  const { chromium } = await import("@playwright/test");
  const docs = loadCorpus(SRC);
  const problems: string[] = [];
  mkdirSync(OUT, { recursive: true });
  mkdirSync(HTML_OUT, { recursive: true });
  const browser = await chromium.launch();
  // Two dots to a pixel, so a page picture stays sharp on today's screens and when it is enlarged; every measure below stays in page pixels (816 x 1056).
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  const manifest: unknown[] = [];
  const pagesText: Record<string, string[]> = {};
  const pagesGeo: Record<string, number[][][][]> = {}; // per document, per page, per text unit (heading, paragraph, list item, table cell, in the order of pages.json): its lines as [first character, x, y, width, height, then (character, left, right) per word] in page-picture pixels
  const pagesBlocks: Record<string, unknown[][]> = {}; // the same pages with their structure (headings, paragraphs, lists, tables), for the page view; the running header and footer are left out
  for (const d of docs) {
    if (d.pages.length !== d.expectedPages) problems.push(`doc ${d.id} (${d.title}): front matter says ${d.expectedPages} pages, source has ${d.pages.length}`);
    const html = docHtml(d);
    writeFileSync(join(HTML_OUT, `doc-${String(d.id).padStart(2, "0")}.html`), html);
    await page.setContent(html, { waitUntil: "load" });
    const fit = await page.$$eval(".page", (boxes) =>
      boxes.map((b) => {
        const body = b.querySelector(".body") as HTMLElement;
        const two = b.classList.contains("two-column");
        const content = body.querySelector(".content") as HTMLElement;
        // One column: the content's height against the box. Two columns: the content flows into columns of the box's height.
        const over = two ? body.scrollWidth > body.clientWidth + 1 : content.offsetHeight > body.clientHeight + 1;
        const used = two ? body.scrollWidth / body.clientWidth : content.offsetHeight / body.clientHeight;
        return { over, used: Math.round(used * 100), text: (b as HTMLElement).innerText.replace(/\s+/g, " ").trim() };
      }),
    );
    fit.forEach((f, i) => {
      if (f.over) problems.push(`doc ${d.id} (${d.title}) page ${i + 1}: content does not fit the page box`);
      else if (f.used < 25) problems.push(`doc ${d.id} (${d.title}) page ${i + 1}: page is only ${f.used}% full; too thin`);
    });
    pagesText[String(d.id)] = fit.map((f) => f.text);
    pagesBlocks[String(d.id)] = await page.$$eval(".page .content", (contents) => contents.map((c) => {
      const t = (el: Element): string => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
      const out: unknown[] = [];
      for (const el of Array.from(c.children)) {
        const tag = el.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag)) out.push({ t: "h", level: Number(tag[1]), text: t(el) });
        else if (tag === "ul" || tag === "ol") out.push({ t: tag, items: Array.from(el.querySelectorAll(":scope > li")).map(t) });
        else if (tag === "table") out.push({ t: "table", rows: Array.from(el.querySelectorAll("tr")).map((r) => Array.from(r.children).map(t)), head: el.querySelectorAll("thead th").length > 0 || el.querySelector("tr")?.children[0]?.tagName === "TH" });
        else if (t(el)) out.push({ t: "p", text: t(el) });
      }
      return out;
    }));
    // Where every line of text sits on the page picture (816 x 1056 px: the box the picture is a screenshot of), so the page view can mark a quoted passage on the real picture.
    const geo = await page.$$eval(".page", (boxes) => boxes.map((box) => {
      const origin = box.getBoundingClientRect();
      const problems: string[] = [];
      const norm = (x: string): string => x.replace(/\s+/g, " ").trim();
      // One text unit -> its lines: [first character, x, y, width, height, then (character, left, right) for each word on the line], x and y in page-picture pixels, word edges as offsets from the line's x.
      const linesOf = (el: Element): number[][] => {
        const raw = el.textContent ?? "";
        if (norm((el as HTMLElement).innerText) !== norm(raw)) problems.push(`innerText and textContent differ for "${norm(raw).slice(0, 40)}"`);
        const nodes: { node: Text; start: number }[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let total = 0;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) { nodes.push({ node: node as Text, start: total }); total += (node as Text).data.length; }
        const at = (offset: number, end: boolean): { node: Text; offset: number } => {
          const hit = nodes.find((n) => (end ? offset > n.start && offset <= n.start + n.node.data.length : offset >= n.start && offset < n.start + n.node.data.length))!;
          return { node: hit.node, offset: offset - hit.start };
        };
        const lines: { s: number; l: number; t: number; r: number; b: number; words: number[][] }[] = [];
        let chars = 0, first = true;
        for (const w of raw.matchAll(/\S+/g)) {
          const from = at(w.index!, false), to = at(w.index! + w[0].length, true);
          const range = document.createRange();
          range.setStart(from.node, from.offset); range.setEnd(to.node, to.offset);
          const start = chars + (first ? 0 : 1); // index in the whitespace-collapsed text
          first = false;
          chars = start + w[0].length;
          // a word that wraps at a hyphen can have two rects: take the union per line
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width < 1) continue;
            const mid = (rect.top + rect.bottom) / 2;
            let line = lines.find((x) => Math.abs((x.t + x.b) / 2 - mid) < rect.height / 2);
            if (!line) { line = { s: start, l: rect.left, t: rect.top, r: rect.right, b: rect.bottom, words: [] }; lines.push(line); }
            line.l = Math.min(line.l, rect.left); line.r = Math.max(line.r, rect.right); line.t = Math.min(line.t, rect.top); line.b = Math.max(line.b, rect.bottom); line.s = Math.min(line.s, start);
            line.words.push([start, rect.left, rect.right]);
          }
        }
        return lines.sort((a, b) => a.t - b.t || a.l - b.l).map((x) => [x.s, Math.round(x.l - origin.left), Math.round(x.t - origin.top), Math.round(x.r - x.l), Math.round(x.b - x.t), ...x.words.sort((p, q) => p[1]! - q[1]!).flatMap((wd) => [wd[0]!, Math.round(wd[1]! - x.l), Math.round(wd[2]! - x.l)])]);
      };
      const units: number[][][] = [];
      const content = box.querySelector(".content")!;
      for (const el of Array.from(content.children)) {
        const tag = el.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag)) units.push(linesOf(el));
        else if (tag === "ul" || tag === "ol") for (const li of Array.from(el.querySelectorAll(":scope > li"))) units.push(linesOf(li));
        else if (tag === "table") for (const r of Array.from(el.querySelectorAll("tr"))) for (const c of Array.from(r.children)) units.push(linesOf(c));
        else if (norm((el as HTMLElement).innerText ?? el.textContent ?? "")) units.push(linesOf(el));
      }
      if (problems.length) throw new Error(problems.join("; "));
      return units;
    }));
    pagesGeo[String(d.id)] = geo;
    geo.forEach((units, i) => {
      const blocks = (pagesBlocks[String(d.id)]![i] ?? []) as { t: string; items?: string[]; rows?: string[][]; text?: string }[];
      const want = blocks.reduce((n, b) => n + (b.items ? b.items.length : b.rows ? b.rows.reduce((m, r) => m + r.length, 0) : 1), 0);
      if (units.length !== want) problems.push(`doc ${d.id} page ${i + 1}: ${units.length} text units on the picture, ${want} in the page text`);
      // The expected text of each unit in the same order; only an empty table cell may have no lines.
      const texts = blocks.flatMap((b) => b.items ? b.items : b.rows ? b.rows.flat() : [(b as { text?: string }).text ?? ""]);
      units.forEach((u, k) => { if (u.length === 0 && (texts[k] ?? "x") !== "") problems.push(`doc ${d.id} page ${i + 1}: text unit ${k} ("${(texts[k] ?? "").slice(0, 30)}") has no lines`); });
    });
    const pdfPath = `${d.slug}.pdf`;
    if (!CHECK_ONLY && !GEO_ONLY) {
      // The picture of page N is a screenshot of the same fixed-size box the PDF's page N is printed from (SPEC 3.5).
      mkdirSync(join(OUT, "pages"), { recursive: true });
      const boxes = await page.$$(".page");
      for (let i = 0; i < boxes.length; i++) await boxes[i]!.screenshot({ path: join(OUT, "pages", `${d.id}-${i + 1}.jpg`), type: "jpeg", quality: 65 });
    }
    if (!CHECK_ONLY && !PICTURES_ONLY && !GEO_ONLY) await page.pdf({ path: join(OUT, pdfPath), width: "8.5in", height: "11in", printBackground: true, preferCSSPageSize: true });
    manifest.push({ id: d.id, slug: d.slug, title: d.title, applies_to: d.appliesTo, applies_from: d.appliesFrom, applies_until: d.appliesUntil, tag: d.tag, audience: d.audience, version: d.version, superseded_by: d.supersededBy, pages: d.pages.length, pdf_path: `docs/${pdfPath}` });
    console.log(`doc ${String(d.id).padStart(2)} ${d.title.padEnd(48)} ${d.pages.length} pages, fill ${fit.map((f) => f.used + "%").join(" ")}`);
  }
  await browser.close();
  if (!CHECK_ONLY && !GEO_ONLY) writeFileSync(join(OUT, "pages.json"), JSON.stringify(pagesBlocks) + "\n"); // also in pictures-only mode: it touches neither the PDFs nor the manifest
  if (!CHECK_ONLY && problems.length === 0) writeFileSync(join(OUT, "geo.json"), JSON.stringify(pagesGeo) + "\n");
  if (!CHECK_ONLY && !PICTURES_ONLY && !GEO_ONLY) {
    writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    writeFileSync(join(OUT, "boxes.json"), JSON.stringify(pagesText, null, 1) + "\n");
  }
  if (problems.length) { console.error("\nPROBLEMS:\n" + problems.join("\n")); process.exit(1); }
  console.log(`\n${docs.length} documents, ${docs.reduce((n, d) => n + d.pages.length, 0)} pages, all boxes fit.`);
}
await main();
