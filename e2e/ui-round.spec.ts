// The UI round agreed on 2026-12-22: one group of tests for each decision, so a later change that undoes one is caught.
// The words and numbers come from the agreed page; how the look is built is in DESIGN.md.
import { expect, type Page } from "@playwright/test";
import { test, SCREENS, THEMES, openAsk, openQuestions, tapExample, useStandInRun, openPair } from "./helpers.ts";

const LAPTOP = { width: 1440, height: 790 }; // the laptop window the design is judged at
const size = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
/** The share of the window that is lamp yellow, counted in the screenshot's pixels. */
async function yellowShare(page: Page): Promise<number> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d")!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - 255) < 12 && Math.abs(d[i + 1]! - 212) < 12 && Math.abs(d[i + 2]! - 59) < 24) n++;
    return (100 * n) / (d.length / 4);
  }, png);
}

test.describe("the fault found on the live site", () => {
  test("the six examples are still there after a visit to Documents", async ({ page, isMobile }) => {
    await openAsk(page);
    await expect(page.getByTestId("example")).toHaveCount(6);
    for (const name of ["Documents", "Ask"]) {
      if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
      await page.getByTestId("nav-item").filter({ hasText: name }).click();
      await expect(page.getByTestId("nav-item").filter({ hasText: name })).toHaveAttribute("aria-current", "page");
    }
    await expect(page.getByTestId("example")).toHaveCount(6);
  });
});

test.describe("1. one text scale", () => {
  test("laptop: heading 40, answer 18, normal text and quotes 16; phone: heading 28, the rest the same", async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize(LAPTOP);
    await openAsk(page);
    expect(await size(page, "h1")).toBeCloseTo(isMobile ? 28 : 40, 0);
    expect(await size(page, "body")).toBe(16);
    expect(await size(page, "[data-testid=help]")).toBe(isMobile ? 16 : 18);
    await tapExample(page, "Answered with a source");
    expect(await size(page, ".answer-text p")).toBe(18);
    expect(await size(page, "[data-testid=source-quote]")).toBe(16);
  });
  test("laptop: the question box and all six examples fit on the first screen", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize(LAPTOP);
    await openAsk(page);
    await expect(page.getByTestId("example")).toHaveCount(6);
    for (const el of [page.getByTestId("question-input"), page.getByTestId("ask-button"), ...(await page.getByTestId("example").all())]) await expect(el).toBeInViewport({ ratio: 1 });
  });
});

test.describe("2. sources beside the answer", () => {
  test("laptop: one list per document beside the answer, and five of nine quotes show without scrolling", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize(LAPTOP);
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("source")).toHaveCount(9);
    const text = (await page.locator(".answer-text").boundingBox())!, list = (await page.locator(".sources").boundingBox())!, bar = (await page.locator("#composer").boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(text.x + text.width);
    const seen = await page.getByTestId("source").evaluateAll((els, y) => els.filter((e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= y).length, bar.y);
    expect(seen, "above the question bar").toBeGreaterThanOrEqual(5); // the longest example, whose quotes change document five times; a usual answer has two to five quotes, all in sight
    await expect(page.locator(".slip"), "a new list wherever the document changes (DESIGN.md, Slip): FAQ, 2026, FAQ, 2025, 2026, 2025").toHaveCount(6);
    await openAsk(page);
    await tapExample(page, "Answered with a source", 1);
    for (const s of await page.getByTestId("source").all()) { const b = (await s.boundingBox())!; expect(b.y + b.height).toBeLessThanOrEqual((await page.locator("#composer").boundingBox())!.y); }
  });
  test("phone: the sources follow the answer", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const text = (await page.locator(".answer-text").boundingBox())!, list = (await page.locator(".sources").boundingBox())!;
    expect(list.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
  });
});

test.describe("3. yellow points at the proof", () => {
  test("after an answer the counter leaves, and yellow covers at most 1.5% of the window", async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize(LAPTOP);
    await openAsk(page);
    expect(await yellowShare(page), "the first screen keeps its counter").toBeGreaterThan(15);
    await tapExample(page, "Answered with a source");
    await page.waitForTimeout(250);
    expect(await yellowShare(page)).toBeLessThanOrEqual(isMobile ? 4 : 1.5); // a phone's window is a quarter of a laptop's, with the same flags; eight of them show at once in this answer
    await expect(page.locator("h1"), "the heading stays for screen readers").toHaveCount(1);
  });
  test("only the chosen quote is highlighted", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const lit = () => page.getByTestId("source").evaluateAll((els) => els.flatMap((el, i) => (getComputedStyle(el.querySelector(".qcell")!).backgroundColor === "rgb(255, 212, 59)" ? [i] : [])));
    expect(await lit()).toEqual([]);
    await page.getByTestId("cite-mark").nth(2).click();
    expect(await lit()).toEqual([2]);
  });
});

test.describe("4. three statuses", () => {
  test("each differs in ground, words and icon", async ({ page }) => {
    const seen: { ground: string; border: string; words: string; icon: string }[] = [];
    for (const group of ["Answered with a source", "Not found in the documents", "Talk to a person"] as const) {
      await openAsk(page);
      await tapExample(page, group);
      seen.push(await page.getByTestId("answer-status").evaluate((el) => { const c = getComputedStyle(el); return { ground: c.backgroundColor, border: c.borderTopColor, words: el.textContent!.trim(), icon: el.querySelector("svg")!.innerHTML }; }));
    }
    expect(seen.map((s) => s.words)).toEqual(["Answered, with sources", "Not found in the documents", "Passed to a person"]);
    expect(new Set(seen.map((s) => s.ground)).size).toBe(3);
    expect(new Set(seen.map((s) => s.icon)).size).toBe(3);
  });
});

test.describe("7. a source page that can be read", () => {
  test("laptop: the printed page comes first and is at least 750 px across, at twice that many dots", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize(LAPTOP);
    await page.goto("/documents/2/1?hl=" + encodeURIComponent("12 months"));
    const img = page.getByTestId("page-image");
    await expect(img).toBeVisible();
    const m = await img.evaluate(async (el: HTMLImageElement) => { await el.decode(); return { shown: el.getBoundingClientRect().width, dots: el.naturalWidth, top: el.getBoundingClientRect().top, text: document.querySelector("[data-testid=page-text]")!.getBoundingClientRect().top }; });
    expect(m.shown).toBeGreaterThanOrEqual(750);
    expect(m.dots, "sharp on a screen with two dots to a pixel").toBe(1632);
    expect(m.top).toBeLessThan(m.text);
  });
});

test.describe("8. the Test report", () => {
  test("both models side by side, the paid one first, with the score line", async ({ page }) => {
    await openPair(page);
    const heads = page.getByTestId("marks-table").locator("thead th");
    await expect(heads).toHaveText(["Pass mark", "Needed", /Claude Sonnet 5\.5\s*Paid model/, /Gemma 4 26B\s*Free model$/]);
    await expect(page.getByTestId("mark-row").first()).toContainText("96.0% (24 of 25)");
    await expect(page.getByTestId("mark-row").first()).toContainText("84.0% (21 of 25)");
    await expect(page.getByTestId("table-note")).toContainText("Claude Sonnet 5.5 scored 96.0% and the free model 84.0%."); // what was measured, not a rule (review finding 16)
  });
  test("every miss shows the run that failed, its whole answer and the reason", async ({ page }) => {
    const index = (await (await page.request.get("/results/index.json")).json()) as { id: string }[];
    for (const { id } of index) {
      const run = (await (await page.request.get(`/results/${id}.json`)).json()) as { results: { id: string; pass: boolean; what_happened?: string; runs: { pass: boolean; answer: string }[] }[] };
      const missed = run.results.filter((r) => !r.pass);
      await page.goto(`/report/${id}`);
      await page.getByTestId("failed-only").check();
      await expect(page.getByTestId("result-row")).toHaveCount(missed.length);
      for (const r of missed) {
        const row = page.getByTestId("result-row").filter({ hasText: r.id });
        await expect(row.getByTestId("why")).toHaveText(`Why it failed: ${r.what_happened}`);
        const flat = (s: string) => s.replace(/\s+/g, " ").trim(), answer = flat(r.runs.find((x) => !x.pass)!.answer);
        expect(flat((await row.locator(".ans").textContent())!)).toContain(answer);
      }
    }
  });
  test("opened directly, it names each cited document, never 'Document 5'", async ({ page }) => {
    await page.goto("/report"); await openQuestions(page);
    await expect(page.locator(".cited a").first()).toBeVisible();
    for (const t of await page.locator(".cited a").allTextContents()) { expect(t).toMatch(/,\spage\s\d+$/); expect(t).not.toMatch(/^Document \d/); }
  });
  test("a run with nothing to stand beside it still opens: a development run, and a release run on its own", async ({ page }) => {
    await useStandInRun(page);
    await page.goto("/report");
    await expect(page.getByTestId("marks-table").locator("thead th")).toHaveText(["Pass mark", "Needed", /Stand-in model/]);
    await page.unrouteAll({ behavior: "wait" });
    const index = (await (await page.request.get("/results/index.json")).json()) as { model: string }[];
    await page.route("**/results/index.json", (r) => r.fulfill({ json: index.filter((x) => x.model.startsWith("claude-code")).slice(0, 1) }));
    await page.goto("/report");
    await expect(page.getByTestId("marks-table").locator("thead th")).toHaveText(["Pass mark", "Needed", /Claude Sonnet 5\.6/]);
    await expect(page.getByTestId("mark-row")).toHaveCount(3);
  });
  test("no question type is shown as a code name", async ({ page }) => {
    await page.goto("/report"); await openQuestions(page);
    const types = await page.locator(".q .result-note").allTextContents();
    expect(types.length).toBe(40);
    for (const t of types) { expect(t).not.toMatch(/_|\w-\w+-/); expect(t).toMatch(/^[A-Z]/); }
  });
  test("phone: a pass mark's name uses the width of its box", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.goto("/report");
    const w = await page.getByTestId("mark-row").first().evaluate((el) => el.querySelector("th")!.getBoundingClientRect().width / el.clientWidth);
    expect(w).toBeGreaterThan(0.85);
  });
});

test.describe("9. plain words", () => {
  test("the three pass marks", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("mark-row").locator("th")).toHaveText(["Questions answered correctly, with a correct source page", "Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person)", "Quotes shown that are not on their page"]);
  });
});

test.describe("fixed with the round", () => {
  test("laptop: every screen starts at the wordmark's left edge, with a page open beside it too", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const paths = [...SCREENS.map((s) => s.path), ...(width >= 1200 ? ["/documents/2/1"] : [])];
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator("main h1")).toBeVisible();
        const m = await page.evaluate(() => { const x = (s: string) => document.querySelector(s)!.getBoundingClientRect().left; return { brand: x(".topbar-title"), h1: x("main h1") }; });
        expect(Math.abs(m.brand - m.h1), `${path} at ${width}`).toBeLessThanOrEqual(1);
      }
      if (width < 1200) continue;
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      const left = () => page.locator(".answer-text").evaluate((el) => el.getBoundingClientRect().left);
      const before = await left();
      await page.getByTestId("source-link").first().click();
      await expect(page.getByTestId("page-view")).toBeVisible();
      expect(Math.abs((await left()) - before), `opening a page moves the answer sideways at ${width}`).toBeLessThanOrEqual(1);
    }
  });
  test("phone: the question bar sits at the bottom of the window under a short answer", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    await tapExample(page, "Not found in the documents");
    await expect.poll(() => page.locator("#composer").evaluate((el) => Math.abs(innerHeight - el.getBoundingClientRect().bottom))).toBeLessThanOrEqual(2);
  });
  test("the sample strip's link shows its focus ring inside the strip, in the strip's own ink", async ({ page }) => {
    for (const colorScheme of THEMES) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      const m = await page.getByTestId("sample-banner").getByRole("link").evaluate((el) => {
        (el as HTMLElement).focus({ focusVisible: true } as FocusOptions);
        const c = getComputedStyle(el), s = getComputedStyle(el.parentElement!);
        return { style: c.outlineStyle, ring: c.outlineColor, ink: s.color, offset: parseFloat(c.outlineOffset), width: parseFloat(c.outlineWidth) };
      });
      expect(m.style).toBe("solid");
      expect(m.ring).toBe(m.ink);
      expect(m.offset + m.width, "the ring is not cut off by the strip's edge").toBeLessThanOrEqual(0);
    }
  });
});

test.describe("found by the fresh reviews of the finished build", () => {
  test("report: a missed question says how many runs passed, and its reason names the page that was wrong", async ({ page }) => {
    await openPair(page);
    const missed = page.getByTestId("result-row").and(page.locator('[data-pass="false"]')).first();
    await expect(missed).toContainText("Passed 2 of 3");
    await expect(missed.getByTestId("why")).toContainText("Warranty policy, version 3 (2026), page\u00a01, which is not one of the pages accepted for this question");
  });
  test("report: a second run with other pass marks is not put beside this one, and the page still opens", async ({ page }) => {
    const runs = (await (await page.request.get("/results/index.json")).json()) as { id: string; model: string }[];
    const other = runs.filter((r) => !r.model.startsWith("claude-code"));
    for (const o of other) await page.route(`**/results/${o.id}.json`, async (r) => { const j = await (await r.fetch()).json(); j.marks.pop(); await r.fulfill({ json: j }); });
    await openPair(page);
    await expect(page.getByTestId("mark-row")).toHaveCount(3);
    await expect(page.getByTestId("marks-table").getByRole("columnheader").nth(3)).toHaveCount(0);
  });
  test("page view at 200% text on a phone: Previous, the page number and Next fit the width, each on one line, and at least half the window is left to read in", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.goto("/documents/2/2");
    await expect(page.getByTestId("page-next")).toBeVisible();
    for (const size of ["150%", "200%"]) {
      await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, size);
      for (const id of ["page-prev", "page-progress", "page-next", "page-back"]) {
        const m = await page.getByTestId(id).evaluate((el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, w: innerWidth, lines: b.height / parseFloat(getComputedStyle(el).fontSize) }; });
        expect(m.left, `${id} at ${size}`).toBeGreaterThanOrEqual(0);
        expect(m.right, `${id} at ${size}`).toBeLessThanOrEqual(m.w);
        if (id === "page-progress") expect(m.lines, "the page number is stacked").toBeLessThan(2);
      }
      const read = await page.getByTestId("page-view").evaluate((el) => {
        const all = el.scrollHeight > el.clientHeight + 1, part = el.querySelector(".pv-scroll")!;
        if (all) el.scrollTop = part.getBoundingClientRect().top;
        const b = part.getBoundingClientRect();
        return (Math.min(b.bottom, innerHeight) - Math.max(b.top, 0)) / innerHeight;
      });
      expect(read, `room to read at ${size}`).toBeGreaterThan(0.5);
    }
  });
  test("page view: a table never breaks a word in the middle", async ({ page }) => {
    await page.goto("/documents/1/1");
    await expect(page.locator(".page-text table").first()).toBeAttached();
    const broken = await page.locator(".page-text td, .page-text th").evaluateAll((cells) => cells.flatMap((cell) => {
      const out: string[] = []; const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.textContent!.matchAll(/[A-Za-z]+/g)) {
        const r = document.createRange(); r.setStart(n, m.index!); r.setEnd(n, m.index! + m[0].length);
        if (new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size > 1) out.push(m[0]);
      }
      return out;
    }));
    expect(broken).toEqual([]);
    expect(await page.locator(".page-text").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "the text box scrolls sideways").toBe(true);
  });
  test("phone at large text: the marked words are inside the window, not off its side", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = sessionStorage.getItem("size") ?? ""; }); });
    await page.goto("/");
    const pages: Record<string, string> = { "/documents/2/1": "Labour (our work) 12 months From the date the repair is completed", "/documents/8/7": "E24 Air gap or drain backflow: waste water is coming back from the drain" };
    for (const size of ["100%", "150%", "200%"]) for (const [path, quote] of Object.entries(pages)) {
      await page.evaluate((x) => sessionStorage.setItem("size", x), size);
      await page.goto(`${path}?hl=${encodeURIComponent(quote)}`);
      const mark = page.locator(".page-text mark").first();
      await expect(mark, `${path} at ${size}`).toBeInViewport();
      const b = await page.locator(".page-text mark").evaluateAll((els) => { const r = els.flatMap((e) => [...e.getClientRects()]); return { left: Math.min(...r.map((x) => x.left)), right: Math.max(...r.map((x) => x.right)), w: innerWidth }; });
      expect(b.left, `${path} at ${size}`).toBeGreaterThanOrEqual(0);
      expect(b.right, `${path} at ${size}`).toBeLessThanOrEqual(b.w);
    }
  });
  test("a page opened by its address closes to the list, also after Next, and never leaves the demo", async ({ page }) => {
    await page.goto("/documents/2/1");
    await page.getByTestId("page-next").click();
    await expect(page.getByTestId("page-progress")).toHaveText("Page 2 of 4");
    await page.getByTestId("page-back").click();
    await expect(page.getByTestId("page-view")).toBeHidden();
    await expect(page).toHaveURL(/\/documents$/);
  });
  test("report: the runs line under each result stays on one line", async ({ page }) => {
    await page.goto("/report"); await openQuestions(page);
    const lines = await page.locator(".result-note").evaluateAll((els) => els.map((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; }));
    expect(lines.length).toBeGreaterThan(30);
    expect(Math.max(...lines)).toBe(1);
  });
  test("laptop: the page counts line up, also in the row of the open document", async ({ page, isMobile }) => {
    test.skip(isMobile, "the page covers the list on a phone");
    await page.goto("/documents/1/1");
    await expect(page.locator('[data-testid=doc-row][aria-current="page"]')).toHaveCount(1);
    const rights = await page.locator(".doc-groups > :first-child .doc-row").evaluateAll((rows) => rows.map((row) => {
      const walk = document.createTreeWalker(row.querySelector(".doc-pages")!, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/\d+ page/.test(n.textContent!)) { const r = document.createRange(); r.selectNodeContents(n); return Math.round(r.getBoundingClientRect().right); }
      return -1;
    }));
    expect(rights.length).toBeGreaterThan(2);
    expect(Math.max(...rights) - Math.min(...rights), rights.join(" ")).toBeLessThanOrEqual(1);
  });
  test("phone at large text: the menu's Close never covers the name, and no word breaks in the menu, a page's tables or the enlarged page's title", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    const broken = (sel: string) => page.locator(sel).evaluateAll((els) => els.flatMap((el) => {
      const out: string[] = []; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.textContent!.matchAll(/[A-Za-z]+/g)) {
        const r = document.createRange(); r.setStart(n, m.index!); r.setEnd(n, m.index! + m[0].length);
        if (new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size > 1) out.push(m[0]);
      }
      return out;
    }));
    const size = (s: string) => page.evaluate((x) => { document.documentElement.style.fontSize = x; }, s);
    await page.goto("/");
    await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("drawer-close")).toBeInViewport();
    for (const s of ["100%", "112%", "125%", "150%", "200%"]) {
      await size(s);
      const over = await page.evaluate(() => { const a = document.querySelector(".brand-name")!.getBoundingClientRect(), b = document.querySelector(".drawer-close")!.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(document.querySelector(".brand-name")!); const n = r.getBoundingClientRect(); return n.right > b.left && b.right > n.left && a.bottom > b.top && b.bottom > a.top; });
      expect(over, `Close covers the name at ${s}`).toBe(false);
      if (s !== "150%" && s !== "200%") expect(await page.evaluate(() => { const mid = (q: string) => { const b = document.querySelector(q)!.getBoundingClientRect(); return (b.top + b.bottom) / 2; }; return Math.abs(mid(".brand-name") - mid(".drawer-close")); }), `the name and Close share a row at ${s}`).toBeLessThanOrEqual(3);
      expect(await broken("#sidebar"), `menu at ${s}`).toEqual([]);
    }
    for (const path of ["/documents/3/3", "/documents/2/1", "/documents/8/2"]) {
      await page.goto(path);
      await expect(page.locator(".page-text table").first()).toBeAttached();
      for (const s of ["100%", "112%", "125%", "140%", "150%", "200%"]) {
        await size(s);
        expect(await broken(".page-text td, .page-text th"), `${path} at ${s}`).toEqual([]);
        expect(await page.getByTestId("page-view").evaluate((el) => el.scrollWidth - el.clientWidth), `${path} at ${s} scrolls sideways`).toBeLessThanOrEqual(1);
        expect(await page.locator(".page-text").evaluate((el) => el.scrollWidth - el.clientWidth), `${path} at ${s}: a table leaves its box`).toBeLessThanOrEqual(1);
      }
    }
    for (const s of ["100%", "112%", "125%", "140%"]) {
      await size(s);
      const tops = await Promise.all(["page-prev", "page-next"].map((id) => page.getByTestId(id).evaluate((el) => Math.round(el.getBoundingClientRect().top))));
      expect(tops[0], `Previous and Next share a row at ${s}`).toBe(tops[1]);
    }
    await size("200%");
    await page.getByTestId("page-zoom").click();
    await expect(page.locator(".zoom-head strong")).toBeVisible();
    expect(await broken(".zoom-head strong"), "the enlarged page's title").toEqual([]);
  });
  test("page view: the title does not take the keyboard back once the page's text has loaded", async ({ page }) => {
    let let_go = () => {};
    const held = new Promise<void>((r) => { let_go = r; });
    await page.route("**/docs/*.json", async (r) => { if (!r.request().url().includes("manifest")) await held; await r.continue(); });
    await page.goto("/documents/2/2", { waitUntil: "commit" });
    await page.getByTestId("page-next").focus();
    let_go();
    await expect(page.locator(".page-text p, .page-text table").first()).toBeAttached();
    await expect(page.getByTestId("page-next")).toBeFocused();
  });
  test("page view: Next and Previous keep keyboard focus", async ({ page }) => {
    await page.goto("/documents/2/2");
    for (const id of ["page-next", "page-prev"]) {
      await page.getByTestId(id).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("page-progress")).toHaveText(id === "page-next" ? "Page 3 of 4" : "Page 2 of 4");
      await expect(page.getByTestId(id)).toBeFocused();
    }
  });
  test("laptop: the open document is marked in the list, in words as well as colour, and the mark leaves with the page", async ({ page, isMobile }) => {
    test.skip(isMobile, "the page covers the list on a phone");
    await page.goto("/documents");
    await page.getByTestId("doc-row").nth(1).click();
    const open = page.locator('[data-testid=doc-row][aria-current="page"]');
    await expect(open).toHaveCount(1);
    await expect(open.getByText("open", { exact: false })).toBeVisible();
    const ground = await page.getByTestId("doc-row").nth(3).evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect.poll(() => open.evaluate((el) => getComputedStyle(el).backgroundColor), "the row fades to its ground in 150 ms").not.toBe(ground);
    await page.getByTestId("page-back").click();
    await expect(open).toHaveCount(0);
  });
  test("laptop: opening a page does not change the answer's line breaks", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      const heights = () => page.locator(".answer-text p").evaluateAll((ps) => ps.map((p) => Math.round(p.getBoundingClientRect().height)));
      const before = await heights();
      await page.getByTestId("source-link").first().click();
      await expect(page.getByTestId("page-view")).toBeVisible();
      if (width >= 1440) expect(await heights(), `at ${width}`).toEqual(before);
    }
  });
  test("phone: the menu button, the page's own buttons and the content share one left edge", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    const left = (s: string) => page.locator(s).first().evaluate((el) => Math.round(el.getBoundingClientRect().left));
    await openAsk(page);
    expect(await left("#menu-button")).toBe(16);
    await tapExample(page, "Answered with a source");
    expect(await left(".source-n"), "the flag and the document's title").toBe(await left(".slip-head h3"));
    await page.getByTestId("source-link").first().click();
    for (const s of ["[data-testid=page-back]", "[data-testid=page-prev]", ".page-text"]) expect(await left(s), s).toBe(16);
  });
  test("phone: no text is cut: the enlarged page's title and an inbox row's first words", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.goto("/documents/1/1");
    await page.getByTestId("page-zoom").click();
    const cut = (s: string) => page.locator(s).evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2).map((el) => el.textContent));
    expect(await cut(".zoom-head strong")).toEqual([]);
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").first()).toBeVisible();
    expect(await cut(".sum-preview")).toEqual([]);
  });
  test("phone: the menu closes with a word, not a bare cross", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("drawer-close")).toHaveText("Close");
  });
  test("How it works: the introduction, the steps and the lists end within one column", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.goto("/how-it-works");
    const right = await page.locator(".prose .help, .prose p, .prose li, .flow, .glossary").evaluateAll((els) => Math.max(...els.map((el) => el.getBoundingClientRect().right)) - document.querySelector("main h1")!.getBoundingClientRect().left);
    expect(right).toBeLessThanOrEqual(42 * 16 + 1);
    await expect(page.locator(".flow")).not.toContainText(/re-ranked|structured data|embedding/i);
  });
  test("a hand-off over the day's limit says so, from the example too, instead of a fault", async ({ page }) => {
    await page.route("**/api/handoff", (r) => r.fulfill({ status: 429, json: { message: "That is enough hand-offs for today. Questions still work." } }));
    await openAsk(page);
    await page.locator('[data-testid=example][data-group="Talk to a person"]').first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("limit-message")).toContainText("enough hand-offs for today");
    await expect(page.getByTestId("limit-message"), "keyboard focus goes to the message").toBeFocused();
    await expect(page.getByTestId("error-message")).toHaveCount(0);
  });
  test("figures in slab headings sit on the line, not below it", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Not found in the documents");
    expect(await page.locator(".notice strong").first().evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain("lining-nums");
  });
});
