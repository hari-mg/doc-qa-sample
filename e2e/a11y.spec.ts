import { expect } from "@playwright/test";
import { test, SCREENS, THEMES, axeViolations, openAsk, tapExample, openExamples } from "./helpers.ts";

test.describe("accessibility (layer J, WCAG 2.2 AA)", () => {
  test("no axe violations on any screen", async ({ page }) => {
    for (const theme of THEMES) {
      await page.emulateMedia({ colorScheme: theme });
      for (const s of SCREENS) {
        await page.goto(s.path);
        await expect(page.getByTestId("sample-banner"), `${s.name} is not built yet`).toBeVisible();
        expect(await axeViolations(page), `${s.name} (${theme})`).toEqual([]);
      }
    }
  });
  test("no axe violations in the answer, not in the documents, hand-off and page view states, light and dark", async ({ page }) => {
    for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    // A fresh page for each answer: examples the visitor opens again stay open, and one half under the pinned bar would be reported although it scrolls clear.
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    expect(await axeViolations(page), `answered (${theme})`).toEqual([]);
    await openAsk(page);
    await tapExample(page, "Not found in the documents");
    expect(await axeViolations(page), `not in the documents (${theme})`).toEqual([]);
    await openAsk(page);
    await tapExample(page, "Talk to a person");
    expect(await axeViolations(page), `hand-off (${theme})`).toEqual([]);
    await page.goto("/documents/5/1?hl=Standard%20call-out");
    expect(await axeViolations(page), `page view (${theme})`).toEqual([]);
    }
  });
  test("a keyboard-only run: Tab reaches the question box, and then the Ask button", async ({ page, browserName }) => {
    await openAsk(page);
    await page.keyboard.press("Tab");
    for (let i = 0; i < 25 && !(await page.getByTestId("question-input").evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(page.getByTestId("question-input")).toBeFocused();
    await expect(page.getByTestId("question-input")).toHaveAccessibleName(/.+/);
    await page.keyboard.type("How long is a quote valid?");
    test.skip(browserName === "webkit", "Safari does not Tab to buttons unless its own setting is on");
    await page.keyboard.press("Tab"); // the Ask button
    await expect(page.getByTestId("ask-button")).toBeFocused();
    await expect(page.getByTestId("ask-button")).toBeEnabled();
  });
  test("by keyboard: a hand-off example leaves focus on its answer, and a source link opens the page on Enter", async ({ page }) => {
    await openAsk(page);
    // The pressed button is disabled while the card is made; focus must go to the answer, not fall to the page.
    await page.locator('[data-testid=example][data-group="Talk to a person"]').first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("handoff-card")).toBeVisible();
    // Chromium drops focus when the pressed button is disabled (then the answer takes it); WebKit keeps it on the button. Either is fine, the page body is not.
    expect(await page.evaluate(() => document.activeElement === document.body), "focus fell to the page when the button was disabled").toBe(false);
    await openExamples(page); // the examples fold away once an answer shows; a keyboard visitor opens them with the summary
    await page.locator('[data-testid=example][data-group="Answered with a source"]').first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("source-link").first()).toBeVisible();
    const link = page.getByTestId("source-link").first();
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("page-view")).toBeVisible();
    await expect(page.getByTestId("page-text").locator("mark").first()).toBeVisible();
  });
  test("the question box has a visible edge: at least 3:1 against what is behind it, in both themes (WCAG 1.4.11)", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await openAsk(page);
      const ratio = await page.getByTestId("question-input").evaluate((el) => {
        const lum = (c: string) => { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { const x = v! / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        const cs = getComputedStyle(el), page = getComputedStyle(document.body).backgroundColor;
        const a = lum(cs.borderTopColor), bgs = [lum(cs.backgroundColor), lum(page.startsWith("rgba(0, 0, 0, 0") ? "rgb(255,255,255)" : page)];
        return Math.min(...bgs.map((b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)));
      });
      expect(ratio, `${scheme}: border against its surroundings`).toBeGreaterThanOrEqual(3);
    }
  });
  test("buttons and links are at least 44 by 44 px on a phone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await openAsk(page);
    for (const el of await page.locator("button:visible, a:visible").all()) {
      const b = (await el.boundingBox())!;
      expect(Math.min(b.width, b.height), await el.innerText()).toBeGreaterThanOrEqual(44);
    }
  });
});
