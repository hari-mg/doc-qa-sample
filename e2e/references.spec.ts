import { expect } from "@playwright/test";
import { test, SITE_CASE_STUDY } from "./helpers.ts";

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

  test("two content widths: reading pages share one, data pages share one, and both sit centred in the window", async ({ page }) => {
    // Control room, round 3: How it works and the case study left about 400 px blank on the right.
    const measure = async (path: string) => { await page.goto(path); await expect(page.locator("main h1")).toBeVisible(); return page.evaluate(() => { const m = document.querySelector("main .wrap")!.getBoundingClientRect(), s = document.documentElement.getBoundingClientRect(); return { w: Math.round(m.width), left: Math.round(m.left - s.left), right: Math.round(innerWidth - m.right) }; }); };
    const read = [await measure("/how-it-works"), await measure("/case-study")];
    const data = [await measure("/"), await measure("/documents"), await measure("/report"), await measure("/inbox")];
    expect(new Set(read.map((m) => m.w)).size, `reading widths ${JSON.stringify(read)}`).toBe(1);
    expect(new Set(data.map((m) => m.w)).size, `data widths ${JSON.stringify(data)}`).toBe(1);
    expect(read[0]!.w).toBeLessThan(data[0]!.w);
    for (const m of [...read, ...data]) expect(Math.abs(m.left - m.right), `left ${m.left} right ${m.right}`).toBeLessThanOrEqual(2);
  });

  test("Case study: a short pointer to the case study on the site, with no key-figure tiles or pictures of its own", async ({ page }) => {
    await page.goto("/case-study");
    const link = page.locator("main").getByRole("link", { name: "Read the case study" });
    await expect(link).toHaveAttribute("href", SITE_CASE_STUDY);
    await expect(page.getByTestId("glance")).toHaveCount(0);
    await expect(page.locator("main img")).toHaveCount(0);
    expect((await page.locator("main").innerText()).length, "the pointer stays short").toBeLessThan(700);
  });

  test("How it works: one flow diagram, Ask to Show, and a 'Built with' line that says what is and is not true yet", async ({ page }) => {
    // Control room, round 3: a picture of the five steps, and the stack named as built (be honest: model chosen by test; not deployed yet).
    await page.goto("/how-it-works");
    const stages = page.getByTestId("flow-stage");
    await expect(stages).toHaveText([/Ask/, /Find/, /Write/, /Check/, /Show/]);
    const xs = await stages.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(xs, "left to right").toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(xs).size, "five different columns").toBe(5);
    await expect(page.getByTestId("flow-check")).toContainText(/code/i);
    const built = page.getByTestId("built-with");
    await expect(built).toContainText(/Cloudflare/);
    await expect(built).toContainText(/Gemma 4/);
    await expect(built).toContainText(/free model/i);
    await expect(built).toContainText(/picked by test/i);
    await expect(built).not.toContainText(/not deployed yet/i); // deployed 2026-12-17 (Hari: "Yes, deploy now with gemma-4")
  });

  test("How it works (Stripe's numbered steps): the five steps form one column, no orphan cell", async ({ page }) => {
    await page.goto("/how-it-works");
    const xs = await page.locator(".flow li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(xs).toHaveLength(5);
    expect(new Set(xs).size, "steps start at different left edges").toBe(1);
  });

});
