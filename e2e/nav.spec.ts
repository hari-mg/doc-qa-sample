import { expect } from "@playwright/test";
import { test, SCREENS } from "./helpers.ts";

test.describe("navigation (layers A, C, G, O)", () => {
  test("every nav item has an icon and a text label, with the agreed names", async ({ page, isMobile }) => {
    await page.goto("/");
    if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
    const items = page.getByTestId("nav-item");
    await expect(items).toHaveCount(SCREENS.length);
    await expect(items.first(), "the drawer has finished opening").toBeVisible();
    await expect.poll(async () => (await items.allInnerTexts()).map((l) => l.trim())).toEqual(SCREENS.map((s) => s.name));
    const labels = await items.allInnerTexts();
    expect(labels.map((l) => l.trim())).toEqual(SCREENS.map((s) => s.name));
    for (const item of await items.all()) await expect(item.getByTestId("nav-icon")).toBeVisible();
  });
  test("the case study is in the sidebar (and the phone drawer), highlighted while it is open", async ({ page, isMobile }) => {
    // Control room, round 3: the case study was reachable only from the banner and a small byline.
    await page.goto("/case-study");
    if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
    const item = page.getByTestId("nav-item").filter({ hasText: "Case study" });
    await expect(item).toBeVisible();
    await expect(item).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("nav-item").filter({ hasText: "Ask" })).not.toHaveAttribute("aria-current", "page");
  });
  test("every page loads directly and on reload as the whole app, not a bare fragment (an outside link or a reload)", async ({ page }) => {
    // Found by the audit of batch 3: /case-study returned a bare HTML fragment with no banner.
    for (const path of ["/", "/documents", "/documents/1/3", "/report", "/inbox", "/how-it-works", "/case-study"]) {
      await page.goto(path);
      await expect(page.getByTestId("app-root"), path).toBeAttached();
      await expect(page.getByTestId("sample-banner"), path).toBeVisible();
      await page.reload();
      await expect(page.getByTestId("sample-banner"), `${path} after a reload`).toBeVisible();
    }
    await page.goto("/case-study");
    await expect(page.locator("main").getByRole("link", { name: "Read the case study" })).toBeVisible();
  });
  test("a missing file is a plain 404, not the app's HTML with a 200", async ({ request }) => {
    for (const path of ["/docs/nope.pdf", "/missing.js", "/shots/nope.png", "/results/nope.json", "/favicon.ico"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(404);
      expect(await res.text(), path).not.toContain("app-root");
    }
    expect((await request.get("/no/such/page")).status()).toBe(404);
  });
  test("no sign-in prompt on any route (layer A is out: public demo)", async ({ page }) => {
    for (const s of SCREENS) {
      await page.goto(s.path);
      await expect(page.getByTestId("sample-banner"), `${s.path} is not built yet`).toBeVisible();
      await expect(page.locator("input[type=password]")).toHaveCount(0);
      await expect(page.getByText(/sign in|log in|create account/i)).toHaveCount(0);
    }
  });
  test("each screen has one line of help", async ({ page }) => {
    for (const s of SCREENS) { await page.goto(s.path); await expect(page.getByTestId("help"), s.name).toBeVisible(); }
  });
  test("the three answer types and their names are explained on How it works", async ({ page }) => {
    await page.goto("/how-it-works");
    // Looked for in the screen's own text, not the sidebar: the nav item "Staff inbox (demo)" would satisfy the check without any explanation on the page.
    for (const name of ["Sources", "Not in the documents", "Talk to a person", "Staff inbox (demo)"]) await expect(page.locator("main").getByText(name, { exact: false }).first()).toBeVisible();
  });
});
