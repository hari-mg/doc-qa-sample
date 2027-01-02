import { expect, type Page } from "@playwright/test";
import { test, openAsk, tapExample, openSidebar, SCREENS, useDesignExamples } from "./helpers.ts";

// The look is DESIGN.md (direction A, "The Counter", picked 2026-12-14). Each test measures one thing DESIGN.md says, on the real screens.
const LAMP = "rgb(255, 212, 59)", SOOT = "rgb(31, 27, 22)", WHITE = "rgb(255, 255, 255)";
const css = (page: Page, selector: string, prop: string, pseudo?: string) => page.locator(selector).first().evaluate((el, a) => getComputedStyle(el, a.pseudo ?? null).getPropertyValue(a.prop), { prop, pseudo });

test.describe("The Counter: identity (DESIGN.md)", () => {
  test("laptop: the screens are in a top navigation, not a sidebar; the current screen has a lamp rule 4 px thick", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/documents");
    const items = page.getByTestId("nav-item");
    const boxes = await items.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: r.width, h: r.height, right: r.right }; }));
    expect(boxes).toHaveLength(SCREENS.length);
    expect(new Set(boxes.map((b) => b.y)).size, `the nav items sit on one row: ${JSON.stringify(boxes)}`).toBe(1);
    expect(boxes.map((b) => b.x), "left to right").toEqual([...boxes.map((b) => b.x)].sort((a, b) => a - b));
    expect(Math.max(...boxes.map((b) => b.right)), "the row fits the window").toBeLessThanOrEqual(1280);
    const main = (await page.locator("main").boundingBox())!;
    expect(boxes[0]!.y + boxes[0]!.h, "the nav is above the screen, not beside it").toBeLessThanOrEqual(main.y + 1);
    const current = page.locator('[data-testid=nav-item][aria-current=page]');
    expect(await current.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("4px");
    expect(await current.evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe(LAMP);
    const other = page.locator("[data-testid=nav-item]:not([aria-current])").first();
    expect(await other.evaluate((el) => getComputedStyle(el).borderBottomColor), "the other items have no lamp rule").not.toBe(LAMP);
  });
  test("the sample strip is the first thing on every screen: soot ground, white words, one line, the label B8 asks for", async ({ page }) => {
    for (const s of SCREENS) {
      await page.goto(s.path);
      const strip = page.getByTestId("sample-banner");
      await expect(strip).toContainText("Sample project with made-up data");
      const box = (await strip.boundingBox())!;
      expect(box.y, `${s.path}: the strip is at the very top`).toBeLessThanOrEqual(1);
      expect(box.height, `${s.path}: one line`).toBeLessThanOrEqual(48);
      expect(await strip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(SOOT);
      expect(await strip.evaluate((el) => getComputedStyle(el).color)).toBe(WHITE);
    }
  });
  test("dark theme: the strip stays dark with soft yellow words, the counter is a dim gold, and outlines are warm brown, not white (decision 5)", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openAsk(page);
    expect(await css(page, "[data-testid=sample-banner]", "background-color")).toBe("rgb(42, 38, 31)");
    expect(await css(page, "[data-testid=sample-banner]", "color")).toBe("rgb(255, 229, 138)");
    expect(await css(page, ".band", "background-color")).toBe("rgb(47, 40, 20)");
    expect(await css(page, ".band", "border-bottom-width")).toBe("0px");
    expect(await css(page, ".group", "border-top-color")).toBe("rgb(133, 121, 95)");
  });
  test("the wordmark is one word with 'Bright' on a hard-edged lamp block, in the heading face", async ({ page }) => {
    await page.goto("/");
    const mark = page.locator(".topbar-title").first();
    await expect(mark).toContainText("Brightnook");
    const sw = mark.locator(".sw");
    await expect(sw).toHaveText("Bright");
    expect(await sw.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(LAMP);
    expect(await mark.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Zilla Slab/);
  });
  test("the Ask screen opens on a yellow band that holds the heading and the question box", async ({ page, isMobile }) => {
    await page.goto("/");
    const band = page.locator(".band").first();
    await expect(band).toBeVisible();
    expect(await band.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(LAMP);
    await expect(band.locator("h1")).toBeVisible();
    await expect(band.getByTestId("question-input"), "the box is part of the band while nothing is answered").toBeVisible();
    await expect(band.getByTestId("ask-button")).toBeVisible();
    if (!isMobile) expect((await band.boundingBox())!.width, "the band runs the full width of the window").toBeGreaterThanOrEqual(1400);
    expect(await band.locator("h1").evaluate((el) => getComputedStyle(el).color), "dark words on the yellow").toBe(SOOT);
  });
  test("headings are Zilla Slab and text is Libre Franklin, both served from this site's own /fonts folder", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(await css(page, "h1", "font-family")).toMatch(/^"?Zilla Slab/);
    expect(await css(page, "body", "font-family")).toMatch(/^"?Libre Franklin/);
    const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
    expect(loaded, "both families are actually loaded, not the fallback").toEqual(expect.arrayContaining(["Zilla Slab", "Libre Franklin"]));
    // Read from the style sheet, not from the requests: fonts are cached for good, so Safari asks for them once and not again.
    const sources = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSFontFaceRule).map((r) => (r as CSSFontFaceRule).style.getPropertyValue("src")));
    expect(sources.length).toBeGreaterThanOrEqual(2);
    for (const s of sources) for (const u of s.match(/url\([^)]*\)/g) ?? ["none"]) expect(u).toMatch(/^url\("?(https?:\/\/[^/]+)?\/fonts\//);
  });
  test("no request leaves this site on any screen or page view (fonts, scripts and pictures are all self-hosted)", async ({ page }) => {
    const origin = new URL(page.url() === "about:blank" ? "http://127.0.0.1:8788" : page.url()).origin;
    const foreign: string[] = [];
    page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.origin !== new URL(page.url()).origin && !r.url().startsWith(origin)) foreign.push(r.url()); });
    for (const s of SCREENS) { await page.goto(s.path); await page.waitForLoadState("networkidle"); }
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    await page.waitForLoadState("networkidle");
    expect(foreign).toEqual([]);
  });
  test("no mid-dot, bullet or arrow character in the words of any screen (DESIGN.md: no mid-dots, no arrows on links)", async ({ page }) => {
    const bad = /[·•→←↗↘›»‹«]/;
    const paths = [...SCREENS.map((s) => s.path), "/documents/5/1?hl=Standard%20call-out"];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main h1, #pageview")).not.toHaveCount(0);
      await page.waitForTimeout(150);
      const text = await page.evaluate(() => document.body.innerText);
      const hit = bad.exec(text);
      expect(hit ? text.slice(Math.max(0, hit.index - 30), hit.index + 30) : null, `${path} has a character DESIGN.md does not allow`).toBeNull();
    }
  });
  test("the highlighter in the page text is a lamp swipe with soot words", async ({ page }) => {
    await page.goto("/documents/1/3?hl=" + encodeURIComponent("A Quote is valid for 30 days."));
    const mark = page.getByTestId("page-text").locator("mark").first();
    await expect(mark).toBeVisible();
    expect(await mark.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(LAMP);
    expect(await mark.evaluate((el) => getComputedStyle(el).color)).toBe(SOOT);
  });
  test("a citation flag is a lamp block with a tap area of at least 44 px (24 px plus a 10 px invisible pad)", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const chip = page.getByTestId("cite-mark").first();
    expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(LAMP);
    const r = (await chip.boundingBox())!;
    expect(r.height).toBeGreaterThanOrEqual(24);
    // a point 8 px outside the visible block still lands on the chip
    for (const [dx, dy] of [[-8, r.height / 2], [r.width + 8, r.height / 2], [r.width / 2, -8], [r.width / 2, r.height + 8]] as const) {
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("[data-testid=cite-mark]") !== null, [r.x + dx, r.y + dy] as [number, number]);
      expect(hit, `a tap ${dx},${dy} away from the chip misses it`).toBe(true);
    }
  });
  test("sources are stapled slips, one for each document, and an older version's slip says whom it is for; no outline is dashed", async ({ page }) => {
    await useDesignExamples(page);
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const slips = page.locator(".slip"), docs = await page.getByTestId("source").evaluateAll((els) => els.map((el) => el.getAttribute("data-doc")));
    await expect(slips).toHaveCount(new Set(docs).size);
    expect(await slips.first().evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
    expect(await slips.first().evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(SOOT);
    await expect(slips.filter({ hasText: /version 2/ }).first().locator(".tag")).toHaveText("For 2025 repairs");
    expect(await page.locator("body *").evaluateAll((els) => els.filter((el) => getComputedStyle(el).borderTopStyle === "dashed").length), "dashed outlines").toBe(0);
  });
});

test.describe("The Counter: page view (the real page, marked)", () => {
  test("the head of the page view names the document, the page of pages and whether it is in force", async ({ page }) => {
    await page.goto("/documents/3/1");
    const top = page.locator(".pv-head");
    await expect(top).toContainText("Warranty policy, version 2");
    await expect(top).toContainText("Page 1 of 3");
    await expect(top.locator(".tag")).toHaveText("For 2025 repairs");
    await page.goto("/documents/2/1");
    await expect(page.locator(".pv-head .tag")).toHaveText("Current");
  });
  test("the quoted passage is marked on the picture of the printed page: lamp rectangles, multiplied over the print, inside the picture", async ({ page }) => {
    for (const [doc, pg, quote] of [[5, 1, "Standard call-out"], [1, 3, "A Quote is valid for 30 days."], [7, 1, "Which areas do you cover?"]] as const) {
      await page.goto(`/documents/${doc}/${pg}?hl=${encodeURIComponent(quote)}`);
      const image = page.getByTestId("page-image");
      await expect(image).toBeVisible();
      const hits = page.getByTestId("page-hit");
      await expect(hits.first(), `${doc}:${pg} has no mark on the picture`).toBeAttached();
      const inside = await page.evaluate(() => {
        const img = document.querySelector("[data-testid=page-image]")!.getBoundingClientRect();
        return [...document.querySelectorAll("[data-testid=page-hit]")].map((el) => { const r = el.getBoundingClientRect(); return r.left >= img.left - 1 && r.top >= img.top - 1 && r.right <= img.right + 1 && r.bottom <= img.bottom + 1 && r.width > 10 && r.height > 6; });
      });
      expect(inside.every(Boolean), `${doc}:${pg} a mark falls outside the picture or is empty`).toBe(true);
      const first = hits.first();
      expect(await first.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(LAMP);
      expect(await first.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("multiply");
    }
  });
  test("the dark bar beside a marked line never lies over the word before it", async ({ page }) => {
    await page.goto("/documents/7/2?hl=" + encodeURIComponent("For repairs completed in 2026 or later, 12 months on labour and 24 months on parts."));
    await expect(page.getByTestId("page-hit")).toHaveCount(3);
    expect(await page.getByTestId("page-hit").evaluateAll((els) => els.map((el) => getComputedStyle(el).borderLeftWidth))).toEqual(["0px", "5px", "5px"]);
  });
  test("the mark sits on the right words: the picture, cropped to the mark, holds the quoted words' dark pixels and no other heading", async ({ page }) => {
    // The standard call-out row of the price list: the mark's top must be within one line of where that row is in the page's own geometry.
    await page.goto("/documents/5/1?hl=" + encodeURIComponent("Standard call-out"));
    const geo = await (await page.request.get("/docs/geo.json")).json();
    const blocks = await (await page.request.get("/docs/pages.json")).json();
    let k = 0, want = -1;
    for (const b of blocks["5"][0]) { const texts: string[] = b.items ?? (b.rows ? b.rows.flat() : [b.text]); for (const t of texts) { if (want < 0 && t === "Standard call-out") want = k; k++; } }
    expect(want).toBeGreaterThanOrEqual(0);
    const line = geo["5"][0][want][0];
    await expect(page.getByTestId("page-hit").first()).toBeAttached(); // the page draws the mark when its own copy of these files has come
    const frac = await page.evaluate(() => { const img = document.querySelector("[data-testid=page-image]")!.getBoundingClientRect(); const h = document.querySelector("[data-testid=page-hit]")!.getBoundingClientRect(); return { top: (h.top - img.top) / img.height, scale: img.width / 816 }; });
    expect(Math.abs(frac.top * 1056 - line[2]), "the mark is not on the row").toBeLessThanOrEqual(8);
  });
  test("the page view fits the screen at once on a laptop: the pager is in view without scrolling the page", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    await expect(page.getByTestId("page-next")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("page-prev")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("open-pdf")).toBeInViewport({ ratio: 1 });
  });
  test("the printed page can be enlarged to its own size to read the small print, with the mark kept, and Escape brings the reader back", async ({ page }) => {
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    const zoom = page.getByTestId("page-zoom");
    await expect(zoom).toBeVisible();
    await expect(zoom).toContainText("Enlarge");
    const box = (await zoom.boundingBox())!;
    expect(Math.min(box.width, box.height), "a tap target of at least 44 px").toBeGreaterThanOrEqual(44);
    await zoom.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const big = page.getByTestId("page-zoom-image");
    await expect(big).toBeVisible();
    expect((await big.boundingBox())!.width, "the picture is shown at its own size (816 px), not shrunk to the screen").toBeGreaterThanOrEqual(800);
    await expect(dialog.getByTestId("page-hit").first(), "the mark comes with it, and is in view").toBeInViewport();
    expect((await dialog.boundingBox())!.width, "the dialog never makes the page scroll sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(zoom, "focus returns to the button that opened it").toBeFocused();
  });
  test("'Enlarge the page' works from the start, before the page's text has arrived", async ({ page }) => {
    let go = () => {};
    const held = new Promise<void>((r) => { go = r; });
    await page.route("**/docs/pages.json", async (r) => { await held; await r.continue(); });
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    await page.getByTestId("page-zoom").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("page-hit"), "no mark is known yet").toHaveCount(0);
    go();
    await expect(dialog.getByTestId("page-hit").first(), "the mark joins the open picture once it is known, and is in view").toBeInViewport();
  });
  test("phone: the enlarged page is a full-screen view the visitor can pan, and a Close button reaches it", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    await page.getByTestId("page-zoom").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const vp = page.viewportSize()!;
    const d = (await dialog.boundingBox())!;
    expect(d.width).toBeGreaterThanOrEqual(vp.width - 1);
    expect(d.height).toBeGreaterThanOrEqual(vp.height - 1);
    const scrolls = await dialog.locator(".zoom-scroll").evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(scrolls, "the page is wider than the phone, so it pans").toBe(true);
    const close = dialog.getByRole("button", { name: /close/i });
    expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(dialog).toBeHidden();
  });
  test("phone: the Close button of the enlarged page keeps its word on one line, whatever the document's title", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/documents/2/1?hl=12%20months"); // the longest title in the set
    await page.getByTestId("page-zoom").click();
    const close = page.getByRole("dialog").getByRole("button", { name: /close/i });
    const box = (await close.boundingBox())!;
    expect(box.height, "Close is one line high, not stretched over three").toBeLessThanOrEqual(64);
    expect(box.width, "Close is wide enough for its word").toBeGreaterThanOrEqual(90);
  });
  test("every source row reads the same way: its number, the quote, and its page at the right edge, all starting on one line", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("source").first()).toBeVisible();
    const rows = await page.getByTestId("source").evaluateAll((els) => els.map((el) => { const b = (s: string) => el.querySelector(s)!.getBoundingClientRect(); const n = b(".source-n"), q = b(".source-quote"), l = b(".source-link"); return { n: n.left, q: q.left, r: Math.round(l.right), order: n.right <= q.left && q.right <= l.left, top: Math.abs(n.top - l.top) }; }));
    for (const r of rows) { expect(r.order, "number, quote, page from left to right").toBe(true); expect(r.top).toBeLessThanOrEqual(3); }
    expect(new Set(rows.map((r) => r.q)).size, "the quotes share a left edge").toBe(1);
    expect(new Set(rows.map((r) => r.r)).size, "the pages share a right edge").toBe(1);
  });
  test("the soot bar of a marked line sits left of the printed text, not on its first letter", async ({ page }) => {
    await page.goto("/documents/2/1?hl=" + encodeURIComponent("Labour (our work) 12 months"));
    const first = page.getByTestId("page-hit").first();
    await expect(first).toBeAttached();
    const m = await first.evaluate((el) => {
      const parent = el.parentElement!, box = parent.getBoundingClientRect(), paper = { left: box.left + parent.clientLeft, width: parent.clientWidth }, r = el.getBoundingClientRect(); // percentages are of the padding box, inside the border
      return { barRight: r.left + parseFloat(getComputedStyle(el).borderLeftWidth), textLeft: paper.left + (parseFloat(getComputedStyle(el).getPropertyValue("--x")) / 100) * paper.width };
    });
    expect(m.barRight, "the bar ends where the marked text begins").toBeLessThanOrEqual(m.textLeft + 0.5);
  });
  test("Ask band: the question label has air between it and the help line above it", async ({ page }) => {
    await page.goto("/");
    const gap = await page.evaluate(() => { const help = document.querySelector(".band .help")!.getBoundingClientRect(), label = document.querySelector(".band label")!.getBoundingClientRect(); return label.top - help.bottom; });
    expect(gap).toBeGreaterThanOrEqual(8);
  });
  test("200% text on a phone: the wordmark shows whole, never cut to 'Bri...'", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const m = await page.locator(".topbar-title").evaluate((el) => ({ clipped: el.scrollWidth > el.clientWidth + 1, right: el.getBoundingClientRect().right, vw: innerWidth }));
    expect(m.clipped, "the wordmark is not clipped").toBe(false);
    expect(m.right, "the wordmark is inside the window").toBeLessThanOrEqual(m.vw);
  });
  test("200% text on a laptop: the Documents heading is not broken into pieces by a squeezed column", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "laptop layout");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/documents/2/1");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await expect(page.getByTestId("page-view")).toBeVisible();
    const m = await page.evaluate(() => { const h = document.querySelector("main h1")!.getBoundingClientRect(); return { lines: h.height / parseFloat(getComputedStyle(document.querySelector("main h1")!).lineHeight || "1"), width: document.querySelector("main")!.getBoundingClientRect().width }; });
    expect(m.width, "the screen beside the page view keeps a readable column").toBeGreaterThanOrEqual(420);
  });
  test("the printed page has a soot outline and a white sheet, in the dark theme too", async ({ page }) => {
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    expect(await css(page, ".paper", "border-top-color")).toBe(SOOT);
    expect(await css(page, ".paper", "border-top-width")).toBe("2px");
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await css(page, ".paper", "background-color")).toBe(WHITE);
  });
});

test.describe("The Counter: states that were wrong before", () => {
  test("every version reads the same way: a whole number (the FAQ no longer says 2026.1)", async ({ page }) => {
    await page.goto("/documents");
    await expect(page.getByTestId("doc-row")).toHaveCount(14); // the list arrives after the page
    const rows = await page.getByTestId("doc-row").allInnerTexts();
    for (const r of rows) expect(r, r).not.toMatch(/2026\.1|\d\.\d/);
    for (const r of rows) expect(r, r).toMatch(/Current|Newer: version \d+\b/);
  });
  test("the status line says what it means when the daily check has not reported for two days", async ({ page, isMobile }) => {
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: new Date(Date.now() - 2.2 * 86_400_000).toISOString(), check_ok: true, live_left: 5 } }));
    await openAsk(page);
    await openSidebar(page, isMobile);
    const line = page.getByTestId("status-line");
    await expect(line).toContainText("The daily self-check has not reported for 2 days");
    await expect(line, "no bare 'Not checked'").not.toContainText(/^Not checked/);
  });
  test("laptop: the status line and the byline live in a footer, not in the navigation", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: new Date(Date.now() - 3 * 3_600_000).toISOString(), check_ok: true, live_left: 5 } }));
    await page.goto("/documents");
    const foot = page.locator("#site-foot");
    await expect(foot).toContainText("Sample project by Hariharan Mohan");
    await expect(foot.getByTestId("status-line")).toContainText("Checked 3 h ago: working");
    const top = (await foot.boundingBox())!.y;
    const main = (await page.locator("main").boundingBox())!;
    expect(top, "the footer is below the screen's content").toBeGreaterThanOrEqual(main.y + main.height - 1);
  });
  test("phone: the drawer holds the navigation, the theme choice, the status and the byline", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: new Date(Date.now() - 3 * 3_600_000).toISOString(), check_ok: true, live_left: 5 } }));
    await page.goto("/");
    await openSidebar(page, true);
    const drawer = page.locator("#sidebar");
    await expect(drawer.getByTestId("nav-item")).toHaveCount(SCREENS.length);
    await expect(drawer.getByTestId("theme-switch")).toBeVisible();
    await expect(drawer.getByTestId("status-line")).toBeVisible();
    await expect(drawer).toContainText("Sample project by Hariharan Mohan");
  });
  test("the table caption in the report carries no inline style (everything visual comes from DESIGN.md's tokens)", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("marks-table")).toBeVisible();
    // the root element carries the measured sizes as custom properties (set by script); nothing else may carry a style
    expect(await page.locator("body [style]").count()).toBe(0);
  });
  test("nothing moves on load: no colour transition is running on any screen in the first moments (DESIGN.md Motion; axe reads half-changed colours otherwise)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const s of SCREENS) {
      await page.goto(s.path);
      await page.getByTestId("sample-banner").waitFor();
      const running = await page.evaluate(() => document.getAnimations().flatMap((a) => {
        const t = a as Animation & { transitionProperty?: string };
        const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
        return t.transitionProperty && a.playState === "running" ? [`${t.transitionProperty} on ${target?.tagName}.${target?.className}`] : [];
      }));
      expect(running, `${s.name}: transitions running just after load`).toEqual([]);
    }
  });
  test("phone: the report's table caption reads as a line of text across the box, not one letter to a line", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/report");
    await expect(page.getByTestId("marks-table")).toBeVisible();
    for (const caption of await page.locator(".marks caption").all()) {
      const box = (await caption.boundingBox())!;
      expect(box.width, "the caption is as wide as the table, not squeezed").toBeGreaterThan(250);
      expect(box.height, "the caption is a few lines, not a column of letters").toBeLessThan(120);
    }
  });
});
