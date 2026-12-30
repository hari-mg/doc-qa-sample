import { expect } from "@playwright/test";
import { test } from "./helpers.ts";

// Each test measures one thing a named reference product does that the screen did not (control room, 2026-12-13: judge every screen
// against a reference and fix what falls short). References and what was taken from each are in HANDOFF "Reference products".
test.describe("screens judged against their reference product", () => {
  test.skip(({ isMobile }) => isMobile, "laptop layout; the phone has its own checks in phone.spec.ts");
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Documents (NotebookLM's source list): every row shows it opens, with a chevron", async ({ page }) => {
    await page.goto("/documents");
    const rows = page.getByTestId("doc-row");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBe(await rows.locator(".chev").count());
  });

  test("Staff inbox (Intercom's list): at least three cards are in view at once, because examples start folded", async ({ page }) => {
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").first()).toBeVisible();
    const inView = await page.getByTestId("inbox-card").evaluateAll((els) => els.filter((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length);
    expect(inView, "inbox cards fully in view on a 1440x900 screen").toBeGreaterThanOrEqual(3);
    await page.getByTestId("inbox-card").first().locator("summary").click();
    await expect(page.getByTestId("inbox-card").first().getByText("The visitor").first()).toBeVisible();
  });

  test("How it works: a 'Built with' line that says what is true today", async ({ page }) => {
    await page.goto("/how-it-works");
    const built = page.getByTestId("built-with");
    await expect(built).toContainText(/Cloudflare/);
    await expect(built).toContainText(/Gemma 4/);
    await expect(built).toContainText(/Claude Sonnet 5\.6, a paid model/);
    await expect(built).toContainText(/84% correct/); // why the free model was replaced stays on the page
    await expect(built).not.toContainText(/not deployed yet/i); // deployed 2026-12-17 (Hari: "Yes, deploy now with gemma-4")
  });

  test("How it works (Stripe's numbered steps): the five steps form one column, no orphan cell", async ({ page }) => {
    await page.goto("/how-it-works");
    const xs = await page.locator(".flow li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(xs).toHaveLength(5);
    expect(new Set(xs).size, "steps start at different left edges").toBe(1);
    await expect(page.locator(".flow li strong"), "the steps are told once, in order").toHaveText(["You ask", "Find", "Write", "Check", "Show"]);
  });

});
