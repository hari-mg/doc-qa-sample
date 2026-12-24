// Room inside every control, measured on the screenshot's pixels: how far the text, icon or arrow a person sees is from the edge of its box.
// First written for sample 5 (2026-12-23); here it also knows a box whose corners differ, and one that fills a clipped corner.
// Element boxes can't tell: the browser's own dropdown arrow ignores padding, and an icon's box has empty space in it (lesson room-inside-controls).
import type { Page } from "@playwright/test";

/** Least room in px, [sides, top and bottom]. The first selector that fits an element decides. */
export type Least = [selector: string, sides: number, ends: number][];
type Box = { name: string; x: number; y: number; w: number; h: number; edge: number; round: number[]; sides: number; ends: number };

let reader: { page: Page; of: Page } | null = null;
/** A blank page that reads pictures: the app's own policy would block it there. */
async function readerFor(page: Page): Promise<Page> {
  if (reader?.of !== page || reader.page.isClosed()) reader = { of: page, page: await page.context().newPage() };
  return reader.page;
}

export type Room = { name: string; left: number; right: number; top: number; bottom: number; sides: number; ends: number };
/** Every control or filled box with less room than it should have. */
export async function tight(page: Page, shoot: () => Promise<Buffer>, least: Least): Promise<string[]> {
  return (await rooms(page, shoot, least)).filter((b) => Math.min(b.left, b.right) < b.sides || Math.min(b.top, b.bottom) < b.ends)
    .map((b) => `${b.name}: left ${b.left}, right ${b.right}, top ${b.top}, bottom ${b.bottom}; wants ${b.sides} and ${b.ends}`);
}
/** The room in every control or filled box in sight. `shoot` takes a screenshot of the window as it stands, at one pixel per px. */
export async function rooms(page: Page, shoot: () => Promise<Buffer>, least: Least): Promise<Room[]> {
  const read = () => page.evaluate((least): Box[] => {
    const seen = new Set<Element>(), out: Box[] = [];
    const radii = (s: CSSStyleDeclaration) => [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => (v.endsWith("%") ? 999 : parseFloat(v)));
    /** The four corners' rounding: the box's own, or that of a clipping box whose corner it fills. */
    const corners = (e: Element, s: CSSStyleDeclaration, r: DOMRect) => {
      const own = radii(s);
      for (let p = e.parentElement; p; p = p.parentElement) {
        const ps = getComputedStyle(p); if (ps.overflow === "visible") continue;
        const q = p.getBoundingClientRect(), b = parseFloat(ps.borderTopWidth) + 1, near = [r.left - q.left < b, r.top - q.top < b, q.right - r.right < b, q.bottom - r.bottom < b], pr = radii(ps);
        [[0, 1], [2, 1], [2, 3], [0, 3]].forEach(([x, y], i) => { if (near[x!] && near[y!]) own[i] = Math.max(own[i]!, pr[i]!); });
      }
      return own;
    };
    const clear = (c: string) => c === "transparent" || c === "rgba(0, 0, 0, 0)";
    for (const [selector, sides, ends] of least) for (const e of document.querySelectorAll<HTMLElement>(selector)) {
      if (seen.has(e)) continue;
      seen.add(e);
      if (!e.checkVisibility({ visibilityProperty: true })) continue;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      const inner = s.outlineStyle !== "none" && parseFloat(s.outlineOffset) < 0 ? parseFloat(s.outlineWidth) : 0;
      const border = Math.max(parseFloat(s.borderLeftWidth), parseFloat(s.borderRightWidth));
      if (clear(s.backgroundColor) && !border && !inner && !e.matches("select")) continue; // nothing drawn, so no edge to crowd
      // Only what is wholly in sight: inside the window and every scrolling box around it.
      let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
      for (let p = e.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflow !== "visible") { const q = p.getBoundingClientRect(); left = Math.max(left, q.left); top = Math.max(top, q.top); right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom); }
      if (r.width < 4 || r.left < left - 0.5 || r.top < top - 0.5 || r.right > right + 0.5 || r.bottom > bottom + 0.5) continue;
      // Skipped when something lies over any part of it: that is another test's business.
      const round = Math.min(Math.max(...radii(s)), r.width / 2, r.height / 2) * 0.3 + 1, dx = Math.max(r.width * 0.03, round), dy = Math.max(r.height * 0.12, round); // inside the rounded corners: a point past one belongs to what lies behind
      const covered = [r.left + dx, r.left + r.width / 2, r.right - dx].some((x) => [r.top + dy, r.top + r.height / 2, r.bottom - dy].some((y) => { const at = document.elementFromPoint(x, y); return !at || !(e.contains(at) || at.contains(e) || (at.closest("label") && at.closest("label") === e.closest("label"))); }));
      if (covered) continue;
      out.push({ name: `${e.tagName.toLowerCase()}.${e.className || e.id} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}"`, x: r.left, y: r.top, w: r.width, h: r.height, edge: Math.max(border, parseFloat(s.borderTopWidth), inner), round: corners(e, s, r), sides, ends });
    }
    return out;
  }, least);
  // The page may redraw while the picture is taken: use one with the same boxes before and after.
  let boxes = await read(), shot = await shoot();
  for (let i = 0; i < 5; i++) {
    const after = await read();
    if (JSON.stringify(after) === JSON.stringify(boxes)) break;
    boxes = after;
    shot = await shoot();
  }
  const blank = await readerFor(page);
  return blank.evaluate(async ([png, boxes]) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0)), picture = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(picture.width, picture.height).getContext("2d", { willReadFrequently: true })!;
    c.drawImage(picture, 0, 0);
    const all: Room[] = [];
    for (const b of boxes) {
      // One px in from the border: a border at a fraction of a px spills into the next one. The px is added back below.
      const x = Math.ceil(b.x + b.edge) + 1, y = Math.ceil(b.y + b.edge) + 1, w = Math.floor(b.x + b.w - b.edge) - 1 - x, h = Math.floor(b.y + b.h - b.edge) - 1 - y;
      if (w < 4 || h < 4) continue;
      const d = c.getImageData(x, y, w, h).data, count = new Map<number, number>();
      const at = (i: number) => (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
      for (let i = 0; i < d.length; i += 4) count.set(at(i), (count.get(at(i)) ?? 0) + 1);
      const ground = [...count].sort((p, q) => q[1] - p[1])[0]![0];
      const far = (i: number) => Math.abs(d[i]! - (ground >> 16)) + Math.abs(d[i + 1]! - ((ground >> 8) & 255)) + Math.abs(d[i + 2]! - (ground & 255)) > 90;
      let l = w, t = h, r = w, m = h;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (!far((j * w + i) * 4)) continue;
        // What shows past a rounded corner is outside the box.
        const px = i + b.edge + 1, py = j + b.edge + 1, west = px < b.w / 2, north = py < b.h / 2;
        const round = Math.min(b.round[north ? (west ? 0 : 1) : west ? 3 : 2]!, b.w, b.h);
        const cx = Math.max(round - px, px - (b.w - 1 - round), 0), cy = Math.max(round - py, py - (b.h - 1 - round), 0);
        if (cx && cy && Math.hypot(cx, cy) > round - b.edge - 1.5) continue;
        l = Math.min(l, i); r = Math.min(r, w - 1 - i); t = Math.min(t, j); m = Math.min(m, h - 1 - j);
      }
      if (l === w) continue; // empty
      l++; r++; t++; m++;
      all.push({ name: b.name, left: l, right: r, top: t, bottom: m, sides: b.sides, ends: b.ends });
    }
    return all;
  }, [shot.toString("base64"), boxes] as const);
}

/** Controls and filled boxes that a box around them cuts off: the edge itself is lost, so `rooms` cannot measure them. A scrolling box may hold more than it shows. */
export const cut = (page: Page, least: Least) => page.evaluate((selectors) => [...document.querySelectorAll<HTMLElement>(selectors)].flatMap((e) => {
  const s = getComputedStyle(e), r = e.getBoundingClientRect();
  if (!e.checkVisibility({ visibilityProperty: true }) || r.width < 4 || (s.backgroundColor === "rgba(0, 0, 0, 0)" && !parseFloat(s.borderLeftWidth))) return [];
  for (let p = e.parentElement; p; p = p.parentElement) {
    const ps = getComputedStyle(p), q = p.getBoundingClientRect();
    if (/auto|scroll/.test(ps.overflowX + ps.overflowY) || q.width <= 1) return [];
    if (ps.overflow === "visible") continue;
    const over = Math.max(q.left - r.left, r.right - q.right, q.top - r.top, r.bottom - q.bottom);
    if (over > 0.5) return [`${e.className || e.tagName} "${(e.textContent ?? "").trim().slice(0, 24)}" is cut ${Math.round(over)}px by ${p.className || p.tagName}`];
  }
  return [];
}), least.map(([selector]) => selector).join(", "));

/** Dropdowns that still show the browser's own arrow. */
export const nativeArrows = (page: Page) => page.evaluate(() => [...document.querySelectorAll("select")].filter((s) => getComputedStyle(s).appearance !== "none").map((s) => s.id || s.name));
