import { expect } from "@playwright/test";
import { test } from "./helpers.ts";

test.describe("Documents and the page view (layers C, L)", () => {
  test("lists the 14 documents, for customers and for staff, each with its page count", async ({ page }) => {
    await page.goto("/documents");
    await expect(page.getByTestId("doc-row")).toHaveCount(14);
    await expect(page.getByTestId("doc-row").nth(0)).toContainText(/6 pages/);
    await expect(page.locator("main h2")).toHaveText(["For customers (9)", "For staff (5)"]);
  });
  test("page view shows the picture and the highlight for a two-column page and a table page", async ({ page, isMobile }) => {
    for (const [doc, pg, quote] of [[7, 1, "Which areas do you cover?"], [5, 1, "Standard call-out"]] as const) {
      await page.goto(`/documents/${doc}/${pg}?hl=${encodeURIComponent(quote)}`);
      await expect(page.getByTestId("page-view")).toBeVisible();
      await expect(page.getByTestId("page-image")).toBeVisible();
      await expect.poll(() => page.getByTestId("page-image").evaluate((i: HTMLImageElement) => i.naturalWidth), "the picture has loaded").toBeGreaterThan(0);
      await expect(page.getByTestId("page-text").locator("mark").first()).toBeVisible();
      await expect(page.getByTestId("page-hit").first()).toBeAttached();
      // A laptop leads with the printed page, a phone with its text (decision 7, 2026-12-22): the quote is in view in whichever comes first.
      await expect(isMobile ? page.getByTestId("page-text").locator("mark").first() : page.getByTestId("page-hit").first(), "the quote is in view when the page view opens").toBeInViewport();
    }
  });
  test("a deep link opens the right page, with arrows and the original PDF", async ({ page }) => {
    await page.goto("/documents/2/3");
    await expect(page.getByTestId("page-view")).toContainText(/Warranty policy, version 3/);
    await expect(page.getByTestId("page-view")).toContainText(/page 3 of 4/i);
    await page.getByTestId("page-next").click();
    await expect(page).toHaveURL(/\/documents\/2\/4/);
    await expect(page.getByTestId("open-pdf")).toHaveAttribute("href", /\.pdf/);
  });
  test("the page view is one scroll region, with no scrollable box inside it, and the quoted passage is in view when it opens", async ({ page, isMobile }) => {
    // Found by the control room's read of the screenshots: the page text sat in its own scroll box inside the panel (two scrollbars) and a line was cut in half by the box's edge.
    await page.goto("/documents/1/3?hl=" + encodeURIComponent("A Quote is valid for 30 days."));
    const mark = isMobile ? page.getByTestId("page-text").locator("mark").first() : page.getByTestId("page-hit").first();
    await expect(mark).toBeAttached();
    await expect(mark, "the quoted passage is not in view when the page view opens").toBeInViewport({ ratio: 1 });
    const nested = await page.locator("#pageview *").evaluateAll((els) => els.filter((el) => !el.classList.contains("pv-scroll") && /(auto|scroll)/.test(getComputedStyle(el).overflowY)).map((el) => el.className || el.tagName));
    expect(nested, "scrollable boxes inside the page view other than the panel itself").toEqual([]);
    await expect(page.getByTestId("open-pdf"), "the buttons scrolled away").toBeInViewport();
  });
  test("the page text keeps its paragraphs and bold headings, and leaves out the running header and footer", async ({ page }) => {
    // Control room, 2026-12-13: the text ran together ("BRIGHTNOOK HOME SERVICES 6. Quotes and approval After ...") and headings fused into sentences.
    await page.goto("/documents/1/3?hl=" + encodeURIComponent("A Quote is valid for 30 days."));
    const text = page.getByTestId("page-text");
    await expect(text.locator("mark").first()).toBeVisible();
    expect(await text.innerText(), "the running header leaks into the text").not.toMatch(/BRIGHTNOOK HOME SERVICES/i);
    expect(await text.innerText(), "the footer leaks into the text").not.toMatch(/Page 3 of 6/);
    expect(await text.locator("h3").count(), "section headings").toBeGreaterThanOrEqual(2);
    expect(await text.locator("h3").first().evaluate((el) => Number(getComputedStyle(el).fontWeight)), "headings are bold").toBeGreaterThanOrEqual(600);
    expect(await text.locator("p").count(), "paragraphs").toBeGreaterThanOrEqual(2);
    expect(await text.locator("mark").first().evaluate((el) => el.closest("p") !== null), "the passage is marked inside its paragraph").toBe(true);
  });
  test("on a phone the page view opens as a full-screen sheet with Back", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/documents/2/1");
    await expect(page.getByTestId("page-view")).toBeVisible();
    const box = await page.getByTestId("page-view").boundingBox();
    const vp = page.viewportSize()!;
    expect(box!.width).toBeGreaterThanOrEqual(vp.width - 1);
    expect(box!.height).toBeGreaterThanOrEqual(vp.height - 1);
    await expect(page.getByTestId("page-back")).toBeVisible();
  });
  test("a page that does not exist says so plainly", async ({ page }) => {
    await page.goto("/documents/2/99");
    await expect(page.getByText(/no such page/i)).toBeVisible();
  });
});
