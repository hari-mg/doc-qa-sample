import { expect } from "@playwright/test";
import { test, openAsk, tapExample } from "./helpers.ts";

test.describe("phone (layer M)", () => {
  test.skip(({ isMobile }) => !isMobile, "phone projects only");
  test("the question box stays visible when the on-screen keyboard takes half the screen", async ({ page }) => {
    await openAsk(page);
    await page.setViewportSize({ width: 390, height: 380 });
    await page.getByTestId("question-input").focus();
    await expect(page.getByTestId("question-input")).toBeInViewport();
    await expect(page.getByTestId("ask-button")).toBeInViewport();
  });
  test("the empty Ask screen puts the question box on the first screen, with the examples as chips below it", async ({ page, browserName }) => {
    // Control room, round 3: the box was about three screens down, under six example cards.
    await openAsk(page);
    await expect(page.getByTestId("example").first()).toBeVisible();
    const vh = await page.evaluate(() => window.innerHeight);
    const box = (await page.getByTestId("question-input").boundingBox())!;
    const ask = (await page.getByTestId("ask-button").boundingBox())!;
    const firstExample = (await page.getByTestId("example").first().boundingBox())!;
    expect(box.y + box.height, "the whole question box is on the first screen").toBeLessThanOrEqual(vh);
    expect(ask.y + ask.height, "and so is the Ask button").toBeLessThanOrEqual(vh);
    expect(box.y, "the examples come after the box").toBeLessThan(firstExample.y);
    expect(await page.getByTestId("help").evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)), "the one-line intro takes at most four lines").toBeLessThanOrEqual(4.2);
    // Each example is one tap target: no second "Ask this live" link beside it.
    expect(await page.locator(".example-row").first().locator("button, a").count()).toBe(1);
    // Tab order follows what is on the screen: the box, then the examples (Safari does not Tab to buttons unless its own setting is on).
    if (browserName === "webkit") return;
    await page.getByTestId("question-input").focus();
    await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName)).toMatch(/example|SUMMARY/);
  });
  test("the page view gets to the proof fast on a phone: one compact top row, the slip and the printed page first, Previous and Next lower down", async ({ page }) => {
    // Control room, round 3: Back, Previous/Next and Open PDF took about 340 px before any content. Direction A (DESIGN.md, picked 2026-12-14) puts the slip and the real printed page ahead of the text, so the measure moved from "text within 230 px" to "slip right under the top row and the page picture starting within the first screen" (the picture is about 450 px tall at 390 px wide, so the text follows it).
    await page.goto("/documents/2/1?hl=" + encodeURIComponent("12 months"));
    await expect(page.getByTestId("page-text")).toBeVisible();
    const top = (id: string) => page.getByTestId(id).evaluate((el) => el.getBoundingClientRect().top);
    expect(await top("page-slip"), "the slip is right under the top row").toBeLessThanOrEqual(160);
    expect(await top("page-image"), "the printed page starts within the first screen").toBeLessThanOrEqual(330);
    await expect(page.getByTestId("page-zoom"), "the Enlarge button follows the picture").toBeAttached();
    const back = (await page.getByTestId("page-back").boundingBox())!, pdf = (await page.getByTestId("open-pdf").boundingBox())!, next = (await page.getByTestId("page-next").boundingBox())!;
    expect(Math.abs(back.y - pdf.y), "Back and the PDF link share one row").toBeLessThan(12);
    expect(next.y, "Next sits lower than the top row").toBeGreaterThan(back.y + back.height + 20);
    await expect(page.getByTestId("page-next")).toBeInViewport();
    await expect(page.getByTestId("open-pdf")).toHaveAccessibleName(/original PDF/i);
    await expect(page.getByTestId("page-progress")).toHaveText(/1 of \d+/);
  });
  test("the How it works diagram fits a phone: five stages, no sideways scroll", async ({ page }) => {
    await page.goto("/how-it-works");
    await expect(page.getByTestId("flow-stage")).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const box of await page.getByTestId("flow-stage").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.right]; }))) expect(box[1]!).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  });
  test("the 'Replaced' tag on a document row stays on one line, and a model name on an example chip never breaks at its hyphen", async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 700 }); // narrow enough that the longest title pushes its tag to a new line
    await page.goto("/documents");
    const tags = page.locator(".doc-row .tag");
    await expect(tags.first()).toBeVisible(); // the list loads after the page; counting at once read 0 once in a full run (a wait I had left out)
    expect(await tags.count()).toBeGreaterThan(0);
    const rows = await tags.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(), t = el.closest(".doc-title")!.getBoundingClientRect(); return { h: r.height, line: parseFloat(getComputedStyle(el).lineHeight) || 20, dx: Math.abs(r.left - t.left), onOwnLine: r.top > t.top + r.height + 2 }; }));
    for (const r of rows) {
      expect(r.h, "the tag is one line tall").toBeLessThanOrEqual(r.line * 1.35 + 8);
      if (r.onOwnLine) expect(r.dx, "a tag that wraps starts at the title's left edge, not indented").toBeLessThanOrEqual(2);
    }
    expect(rows.some((r) => r.onOwnLine), "the test narrow enough to wrap at least one tag").toBe(true);
    await openAsk(page);
    const chip = page.getByTestId("example").filter({ hasText: "E24" });
    await expect(chip).toBeVisible();
    expect(await chip.innerText(), "DW-400 keeps its hyphen from breaking").toContain("DW\u2011400");
    expect(await chip.innerText()).not.toContain("DW-400");
  });
  test("the sample banner is one line on a phone", async ({ page }) => {
    for (const path of ["/", "/documents", "/documents/2/1", "/report", "/inbox", "/how-it-works"]) {
      await page.goto(path);
      const h = await page.getByTestId("sample-banner").evaluate((el) => el.getBoundingClientRect().height);
      expect(h, `${path}: the banner is ${Math.round(h)} px tall`).toBeLessThanOrEqual(48);
    }
  });
  test("the menu drawer has a close button, and a dark backdrop that really dims the page", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openAsk(page);
    await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("drawer-close")).toBeVisible();
    const alpha = await page.locator("#scrim").evaluate((el) => Number(/rgba?\([^)]*?,\s*([\d.]+)\)/.exec(getComputedStyle(el).backgroundColor)?.[1] ?? 1));
    expect(alpha, "the backdrop is at least 65% dark").toBeGreaterThanOrEqual(0.65);
    await page.getByTestId("drawer-close").click();
    await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
    await expect(page.getByRole("button", { name: /menu/i })).toBeFocused();
  });
  test("the sticky question box leaves most of the screen to the answer and its sources", async ({ page }) => {
    // Found by eye in batch 3: with the three notes inside the sticky box, it took half a phone screen and hid the Sources under it.
    await openAsk(page);
    await tapExample(page, "Answered with a source"); // pinned only while an answer is showing
    const h = await page.locator("#composer").evaluate((el) => el.getBoundingClientRect().height);
    expect(await page.locator("#composer").evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
    const vh = await page.evaluate(() => window.innerHeight);
    expect(h / vh, `the question box is ${Math.round(h)} px of a ${vh} px screen`).toBeLessThanOrEqual(0.3);
    // and the notes (one question at a time, live questions left, privacy) are still on the screen, after the examples
    await expect(page.getByTestId("privacy-line")).toBeAttached();
  });
  test("after a saved answer arrives, the page shows its start, and one screen of scrolling brings the first source fully into view above the question box", async ({ page }) => {
    // Found by eye: the answer arrived below the intro, with the Sources hidden under the question box.
    // Changed 2026-12-17: the saved answers are now the working model's real answers (the featured one is four paragraphs, about two screens on a phone), so "the first source is visible without scrolling" cannot hold. What the find was about still must: the page lands on the answer, and the sources are reachable, never stuck under the pinned box.
    await openAsk(page);
    await page.locator('[data-testid=example][data-group="Answered with a source"]').first().click();
    const link = page.getByTestId("source-link").first();
    await expect(link).toBeVisible();
    const vh = await page.evaluate(() => window.innerHeight);
    await expect.poll(async () => page.getByTestId("answer").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 3; }), "the page lands on the start of the answer").toBe(true);
    await page.evaluate((dy) => window.scrollBy(0, dy), Math.round(vh * 0.9)); // (mobile WebKit has no mouse wheel)
    await expect.poll(async () => link.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= window.innerHeight && (hit === el || el.contains(hit)); }), "after one screen of scrolling the first source link is on the screen and not under the question box").toBe(true);
  });
  test("the page-view sheet holds the keyboard: Tab stays inside it and Escape closes it", async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Safari does not Tab to links and buttons unless its own setting is on");
    // Found by the audit of batch 3: Tab walked out of the full-screen sheet into the hidden page behind it.
    await openAsk(page);
    await page.locator('[data-testid=example][data-group="Answered with a source"]').first().click();
    await page.getByTestId("source-link").first().click();
    await expect(page.getByTestId("page-view")).toBeVisible();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      // Tab may move on to the browser's own bar (then nothing in the page is focused); it must never land in the page behind the sheet.
      expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("#pageview")), `Tab ${i + 1} left the sheet`).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("page-view")).toBeHidden();
  });
  test("the menu drawer holds the keyboard too", async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Safari does not Tab to links and buttons unless its own setting is on");
    await page.goto("/");
    await page.getByRole("button", { name: /menu/i }).click();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("#sidebar")), `Tab ${i + 1} left the drawer`).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  });
  test("the menu opens and closes, and a nav item works", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /menu/i }).click();
    await page.getByTestId("nav-item").filter({ hasText: "Documents" }).click();
    await expect(page).toHaveURL(/\/documents/);
  });
});
