// Where a quoted passage sits on the picture of the printed page. Pure functions, no DOM, so a unit test can run them (test/unit/geo.test.ts).
// public/docs/pages.json holds each page as blocks of text; public/docs/geo.json holds, for the same text units in the same order,
// the lines of each unit on the 816 x 1056 page picture: [first character, x, y, width, height, then (character, left, right) for every word].

export const PAGE_W = 816, PAGE_H = 1056;

/** The page's text units in reading order: headings and paragraphs, list items, table cells. Same order as the build wrote the geometry. */
export function unitsOf(blocks) {
  const units = [];
  for (const b of blocks) {
    if (b.t === "h" || b.t === "p") units.push(b.text);
    else if (b.items) units.push(...b.items);
    else if (b.rows) for (const r of b.rows) units.push(...r);
  }
  return units;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * The words of a quote as patterns. A hyphen matches with or without a space after it, either way round (a line that breaks after one is read as "no- show").
 * A numbered list's own number, which a quote may carry from one item to the next, is not in the page's text units, so it may be missing.
 */
function patterns(quote) {
  const words = quote.trim().replace(/(?<=\S)-\s+/g, "-").split(/\s+/).filter(Boolean);
  return words.map((w, i) => {
    const one = `${esc(w).replace(/-/g, "-\\s*")}${i < words.length - 1 ? (w.endsWith("-") ? "\\s*" : "\\s+") : ""}`;
    return i > 0 && i < words.length - 1 && /^\d{1,2}\.$/.test(w) && /[.:;!?]$/.test(words[i - 1]) ? `(?:${one})?` : one;
  });
}
const firstOf = (text, parts) => { const m = new RegExp(parts.join("").replace(/\\s[+*](?=$)/, ""), "i").exec(text); return m ? [m.index, m.index + m[0].trimEnd().length] : null; };

/** Where the whole quote stands in the text, as [start, end), or null. */
export function wholeRange(text, quote) {
  return quote?.trim() ? firstOf(text, patterns(quote)) : null;
}

/** The quote's place in the text as [start, end), or null. If the whole quote is not there, the longest run of its first words (three at least): good enough to mark a place, never to stand for the quote. */
export function findRange(text, quote) {
  if (!quote?.trim()) return null;
  const parts = patterns(quote);
  for (let n = parts.length; n >= Math.min(3, parts.length); n--) {
    const at = firstOf(text, parts.slice(0, n));
    if (at) return at;
  }
  return null;
}

/** Rectangles (page-picture pixels) over the words of the quote: one per marked line; the cells of one table row become one band. `mid`: other words stand before it on its line. */
export function markRects(blocks, geoPage, quote) {
  const units = unitsOf(blocks);
  const range = findRange(units.join(" "), quote);
  if (!range || !geoPage) return [];
  const rects = [];
  let at = 0;
  units.forEach((text, k) => {
    const start = at, end = at + text.length;
    at = end + 1;
    if (range[1] <= start || range[0] >= end) return;
    const from = Math.max(range[0], start) - start, to = Math.min(range[1], end) - start;
    for (const line of geoPage[k] ?? []) {
      const [, x, y, , h, ...words] = line;
      let left = Infinity, right = -Infinity, mid = false;
      for (let i = 0; i < words.length; i += 3) {
        const c = words[i];
        const len = (/^\S+/.exec(text.slice(c)) ?? [""])[0].length;
        if (c + len <= from) mid = true;
        else if (c < to) { left = Math.min(left, words[i + 1]); right = Math.max(right, words[i + 2]); }
      }
      if (left === Infinity) continue;
      rects.push({ x: x + left, y, w: right - left, h, ...(mid ? { mid } : {}) });
    }
  });
  // cells of one row sit on one line: join the rectangles whose lines overlap
  rects.sort((a, b) => a.y - b.y || a.x - b.x);
  const merged = [];
  for (const r of rects) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.y + last.h / 2 - (r.y + r.h / 2)) < Math.min(last.h, r.h) / 2) {
      const x0 = Math.min(last.x, r.x), x1 = Math.max(last.x + last.w, r.x + r.w), y0 = Math.min(last.y, r.y), y1 = Math.max(last.y + last.h, r.y + r.h);
      if (r.x < last.x) { delete last.mid; if (r.mid) last.mid = true; } // the leftmost part says what stands before the band
      Object.assign(last, { x: x0, w: x1 - x0, y: y0, h: y1 - y0 });
    } else merged.push({ ...r });
  }
  // a little air around the words, kept inside the picture
  return merged.map((r) => {
    const x = Math.max(0, r.x - 3), y = Math.max(0, r.y - 2);
    return { x, y, w: Math.min(PAGE_W, r.x + r.w + 3) - x, h: Math.min(PAGE_H, r.y + r.h + 2) - y, ...(r.mid ? { mid: true } : {}) };
  });
}

/** The text units with the printed line each sits on: the cells of one table row share a line. */
function unitsWithRows(blocks) {
  const out = [];
  let row = 0;
  for (const b of blocks) {
    if (b.t === "h" || b.t === "p") out.push({ text: b.text, row: row++ });
    else if (b.items) for (const item of b.items) out.push({ text: item, row: row++ });
    else if (b.rows) for (const cells of b.rows) { const id = row++; for (const cell of cells) out.push({ text: cell, row: id }); }
  }
  return out;
}

/**
 * The quote as the page prints it: one line for each table row or paragraph it touches, each line a list of the quoted cells (or the quoted words of a paragraph).
 * null when the whole quote is not on the page, so the caller shows the quote as it was given: a part of it never stands in its place.
 */
export function quoteLines(blocks, quote) {
  const units = unitsWithRows(blocks);
  const range = wholeRange(units.map((u) => u.text).join(" "), quote);
  if (!range) return null;
  const lines = [];
  let at = 0, lastRow = -1;
  for (const u of units) {
    const start = at, end = at + u.text.length;
    at = end + 1;
    if (range[1] <= start || range[0] >= end) continue;
    const piece = u.text.slice(Math.max(range[0], start) - start, Math.min(range[1], end) - start).trim();
    if (!piece) continue;
    if (u.row === lastRow) lines[lines.length - 1].push(piece); else lines.push([piece]);
    lastRow = u.row;
  }
  return lines;
}

const wordsOf = (text) => new Set((text.toLowerCase().match(/[\p{L}\d]+(?:-\d+)*/gu) ?? []).map((w) => w.replace(/(?<=\p{L}{3})(?:ies|ing|ed|es|s|y|e)$/u, "")));
/**
 * The page's line that shares most with the question, as its printed cells or as one sentence; null when nothing is shared.
 * `all` is every page of every document: a word that stands on few pages counts for more than one that stands on most, so no list of common words is needed.
 */
export function nearLine(blocks, question, all) {
  const asked = [...wordsOf(question)], pages = Object.values(all).flat().map((b) => wordsOf(unitsOf(b).join(" ")));
  const weight = new Map(asked.map((w) => { const on = pages.filter((p) => p.has(w)).length; return [w, on ? Math.log(pages.length / on) : 0]; }));
  const lines = blocks.flatMap((b) => (b.rows ? b.rows.slice(b.head ? 1 : 0).map((r) => r.filter((c) => c.trim())) : b.items ? b.items.map((t) => [t]) : b.t === "p" ? b.text.split(/(?<=[.!?])\s+(?=\p{Lu})/u).map((t) => [t]) : []));
  let best = null, most = 0;
  for (const cells of lines) {
    const has = wordsOf(cells.join(" ")), sum = asked.reduce((n, w) => n + (has.has(w) ? weight.get(w) : 0), 0);
    if (sum > most && cells.join(" ").length > 15) { best = cells; most = sum; }
  }
  return best;
}
