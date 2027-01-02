import { expect } from "@playwright/test";
import { test, SCREENS, THEMES, WIDTHS, openAsk, tapExample, slicedByQuestionBox } from "./helpers.ts";

test.describe("layout (layer B)", () => {
  test.skip(({ isMobile }) => isMobile, "widths are driven inside the test; run on the desktop project");
  test("six widths by two themes: every screen captured, none scrolls sideways", async ({ page }) => {
    for (const w of WIDTHS) for (const theme of THEMES) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      for (const s of SCREENS) {
        await page.goto(s.path);
        await expect(page.getByTestId("sample-banner"), `${s.name} is not built yet`).toBeVisible();
        await page.screenshot({ path: `test-results/shots/${s.path === "/" ? "ask" : s.path.slice(1)}-${w}-${theme}.png`, fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${s.name} ${w} ${theme}`).toBe(true);
      }
    }
  });
  test("at 1440 the chat column is at least 560 px and the page view opens beside it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await page.getByTestId("source-link").first().click();
    await expect(page.getByTestId("page-view")).toBeVisible();
    const chat = (await page.getByTestId("answer").boundingBox())!;
    const view = (await page.getByTestId("page-view").boundingBox())!;
    expect(chat.width).toBeGreaterThanOrEqual(560);
    expect(view.x).toBeGreaterThanOrEqual(chat.x + chat.width - 1);
  });
  test("a laptop uses its width: the nav is a row above the screen, and the question box spans most of the window at 1280", async ({ page }) => {
    // The Counter (DESIGN.md) has a top navigation, no sidebar: the screen gets the whole width.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const nav = (await page.getByTestId("nav-item").first().boundingBox())!;
    const main = (await page.getByTestId("question-input").boundingBox())!;
    expect(nav.y + nav.height).toBeLessThanOrEqual(main.y);
    expect(main.width, "the question box uses the width").toBeGreaterThanOrEqual(640);
  });
  test("a tall answer runs under a fade above the pinned question box, so a cut line reads as 'more below'", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const fade = await page.evaluate(() => { const s = getComputedStyle(document.querySelector("#composer")!, "::before"); return { h: parseFloat(s.height), events: s.pointerEvents, bg: s.backgroundImage }; });
    expect(fade.h).toBeGreaterThanOrEqual(16);
    expect(fade.events, "the fade never blocks a tap").toBe("none");
    expect(fade.bg).toContain("gradient");
  });
  test("at rest, the pinned question box never cuts through a line of text: six widths, two themes, every Ask state", async ({ page }) => {
    test.slow(); // 48 screens in one test
    // Found by a read of the screenshots: the example cards were sliced through the middle of a line by the pinned box.
    for (const w of WIDTHS) for (const theme of THEMES) {
      await page.setViewportSize({ width: w, height: w <= 480 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: theme });
      await openAsk(page);
      expect(await slicedByQuestionBox(page), `empty Ask at ${w} ${theme}`).toEqual([]);
      for (const group of ["Answered with a source", "Not found in the documents", "Talk to a person"] as const) {
        await tapExample(page, group).catch((e) => { throw new Error(`${group} at ${w} ${theme}: ${e.message.split("\n")[0]}`); });
        await page.waitForTimeout(250);
        expect(await slicedByQuestionBox(page), `${group} at ${w} ${theme}`).toEqual([]);
        await page.evaluate(() => localStorage.removeItem("session_id")); // a fresh visitor each time: 10 hand-off cards a session is a cap this test must not hit
        await page.reload();
      }
    }
  });
  test("at 200% browser zoom (a 640 px viewport) there is no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 450 });
    for (const s of SCREENS) {
      await page.goto(s.path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), s.name).toBe(true);
    }
  });
  test("at 200% text size (the browser's font setting, not zoom) nothing scrolls sideways and the Ask button can be reached", async ({ page }) => {
    // Media queries are in em and follow the browser's own text size, but a root font-size set by a script does not move them, so a wide viewport with big text would
    // test a layout nobody gets (a real 200% text setting at 1280 px is the 40 em phone layout). 390 and 640 px are phone layouts either way, which is what 200% text produces.
    for (const width of [390, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript(() => { document.documentElement.style.fontSize = "200%"; });
      for (const s of SCREENS) {
        await page.goto(s.path);
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        await page.waitForTimeout(50);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${s.name} at ${width}`).toBe(true);
      }
      // the page view too, and the Menu button must not break its word across lines
      for (const path of ["/documents/1/3?hl=Quote"]) {
        await page.goto(path);
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        await page.waitForTimeout(80);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} at ${width}`).toBe(true);
      }
      await openAsk(page);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      if (width === 390) {
        const lines = await page.locator("#menu-button span").evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight === "normal" ? String(parseFloat(getComputedStyle(el).fontSize) * 1.2) : getComputedStyle(el).lineHeight)));
        expect(lines, "the Menu label wraps").toBe(1);
        const titleLines = await page.locator(".topbar-title").evaluate((el) => Math.round(el.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).fontSize) * 1.2)));
        expect(titleLines, "the app name in the top bar is broken across lines (it should stay on one line and be cut with an ellipsis)").toBeLessThanOrEqual(1);
        await tapExample(page, "Answered with a source"); // the question box is pinned only while there is an answer on the screen
        await page.waitForTimeout(120);
        const share = await page.locator("#composer").evaluate((el) => (getComputedStyle(el).position === "sticky" ? el.getBoundingClientRect().height / window.innerHeight : 0));
        expect(await page.locator("#composer").evaluate((el) => el.classList.contains("pinned")), "the question box is not pinned with an answer showing").toBe(true);
        expect(share, "a sticky question box takes more than a third of the screen").toBeLessThanOrEqual(0.34);
      }
      await page.getByTestId("question-input").fill("What is the call-out fee?");
      await page.getByTestId("ask-button").scrollIntoViewIfNeeded();
      const box = await page.getByTestId("ask-button").boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width, `Ask button inside the screen at ${width}`).toBe(true);
      const hit = await page.getByTestId("ask-button").evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return top === el || el.contains(top); });
      expect(hit, `Ask button not covered at ${width}`).toBe(true);
    }
  });
});
