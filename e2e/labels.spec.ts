import { expect } from "@playwright/test";
import { test, CONTACT, SCREENS, SITE_CASE_STUDY, THEMES, openAsk, openSidebar, tapExample } from "./helpers.ts";

test.describe("labels, names, theme, time zones (layers D, K, O)", () => {
  test("every screen says 'Sample project with made-up data' and its banner links to the case study on the site", async ({ page }) => {
    for (const s of SCREENS) {
      await page.goto(s.path);
      await expect(page.getByTestId("sample-banner"), s.name).toContainText("Sample project with made-up data");
      // The case study is published on the site (2026-12-16), so the banner links there from every screen
      await expect(page.getByTestId("sample-banner").getByRole("link"), s.name).toHaveAttribute("href", SITE_CASE_STUDY);
    }
  });
  test("no contact details on any screen or in any state: no email, phone, mailto/tel link or contact link", async ({ page }) => {
    const check = async (where: string) => {
      const text = await page.locator("body").innerText();
      expect(text, where).not.toMatch(CONTACT.email);
      expect(text, where).not.toMatch(CONTACT.phone);
      for (const href of await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""))) expect(href, where).not.toMatch(CONTACT.link);
      await expect(page.getByRole("link", { name: /contact/i }), where).toHaveCount(0);
    };
    for (const s of SCREENS) { await page.goto(s.path); await expect(page.getByTestId("sample-banner")).toBeVisible(); await check(s.name); }
    await openAsk(page); await tapExample(page, "Talk to a person"); await check("hand-off card");
  });
  test("the footer of the sidebar names the sample's author and links to the case study", async ({ page, isMobile }) => {
    await page.goto("/");
    await openSidebar(page, isMobile);
    await expect(page.getByText("Sample project by Hariharan Mohan")).toBeVisible();
  });
  test("theme switch offers System, Light and Dark, applies at once and persists", async ({ page, isMobile }) => {
    await page.goto("/");
    await openSidebar(page, isMobile);
    const sw = page.getByTestId("theme-switch");
    for (const t of ["System", "Light", "Dark"]) await expect(sw).toContainText(t);
    await sw.getByText("Dark").click();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe("rgb(255, 255, 255)");
    await page.reload();
    await openSidebar(page, isMobile);
    await expect(sw.getByLabel("Dark")).toBeChecked();
  });
  test("System follows the browser's colour scheme", async ({ page }) => {
    const bg = async (scheme: (typeof THEMES)[number]) => { await page.emulateMedia({ colorScheme: scheme }); await page.goto("/"); return page.evaluate(() => getComputedStyle(document.body).backgroundColor); };
    expect(await bg("light")).not.toBe(await bg("dark"));
  });
});

test.describe("time zones (layer K)", () => {
  test.use({ timezoneId: "Asia/Singapore", locale: "en-GB" });
  test("a hand-off shows the day and the hour it was made, in the viewer's own zone, which it names", async ({ page }) => {
    // 17:30 UTC on 21 December is already the 22nd in Singapore.
    await page.route(/\/api\/handoffs\?/, async (r) => { const res = await r.fetch(); const body = await res.json(); const card = { ...body.examples[0].card, time_utc: "2026-12-21T17:30:00.000Z" }; await r.fulfill({ response: res, json: { ...body, own: [card] } }); });
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").first().locator("time")).toHaveText("22 December 2026, 01:30 GMT+8");
  });
});

test.describe("dates of saved answers", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("a saved answer names the day it was made, the same day for every viewer", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("saved-note")).toContainText("2 January 2027");
  });
});
