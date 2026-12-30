// Each test here measures a defect a fresh design reviewer named from the screenshots of the first build of direction A (2026-12-14).
// All were written before the fix and run red first (output in the HANDOFF).
import { expect } from "@playwright/test";
import { test, openAsk, tapExample, SCREENS, useStandInRun, useDesignExamples } from "./helpers.ts";

const WARRANTY_QUOTE = "Labour (our work) 12 months From the date the repair is completed Parts fitted by Brightnook 24 months";

test.describe("fresh reviewer's findings on the built screens (DESIGN.md)", () => {
  test("the Ask button works from the start: with nothing typed it puts the cursor in the box and sends nothing", async ({ page }) => {
    let sent = 0;
    await page.route("**/api/ask", (r) => { sent++; return r.abort(); });
    await openAsk(page);
    await expect(page.getByTestId("ask-button")).toBeEnabled();
    await page.getByTestId("ask-button").click();
    await expect(page.getByTestId("question-input")).toBeFocused();
    expect(sent).toBe(0);
  });

  test("the pinned question box is a compact bar: no more than 120 px tall and a short placeholder", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const box = (await page.locator("#composer").boundingBox())!;
    expect(box.height, "pinned box height").toBeLessThanOrEqual(120);
    expect(await page.getByTestId("question-input").getAttribute("placeholder")).toBe("Ask another question");
  });

  test("a version that still holds for some repairs says so in the Documents list, as it does on its slip, on butter and not in brick", async ({ page }) => {
    await page.goto("/documents");
    const tag = page.locator(".doc-row .tag").first();
    await expect(tag).toHaveText("For 2025 repairs");
    expect(await tag.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 241, 176)");
  });

  test("laptop: with the page view open, the Documents column keeps the header's left edge", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "laptop layout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/documents/2/1");
    await expect(page.getByTestId("page-view")).toBeVisible();
    const m = await page.evaluate(() => {
      const brand = document.querySelector(".topbar-title")!.getBoundingClientRect().left;
      const h1 = document.querySelector("main h1")!.getBoundingClientRect().left;
      return { brand, h1 };
    });
    expect(Math.abs(m.brand - m.h1), "heading and wordmark share a left edge").toBeLessThanOrEqual(2);
  });

  test("the page title in the panel head is not drawn as a text field", async ({ page }) => {
    await page.goto("/documents/2/1");
    await expect(page.getByTestId("page-view")).toBeVisible();
    const style = await page.locator("#pv-title").evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(style, "a heading that only receives focus from script needs no ring").toBe("none");
  });

  test("a table quote is one continuous marked line per row, with the cells set apart by a colon and commas", async ({ page }) => {
    await useDesignExamples(page);
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const lines = page.getByTestId("source").first().locator(".qline");
    await expect(lines).toHaveCount(2);
    for (const line of await lines.all()) expect(await line.locator(".qcell").count(), "one marked run per row").toBe(1);
    // (The first version of this test expected the capital "From", copied from the page's table cell; joined into one line it reads as a slip of the pen. Mockup A has "from".)
    await expect(lines.first()).toHaveText(/^Labour \(our work\): 12 months, from the date the repair is completed$/);
  });

  test("laptop: the wordmark and the screens share one row, and the theme choice lives in the footer", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "laptop layout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const m = await page.evaluate(() => {
      const brand = document.querySelector(".topbar-title")!.getBoundingClientRect(), nav = document.querySelector("#nav")!.getBoundingClientRect();
      return { brandMid: brand.top + brand.height / 2, navTop: nav.top, navBottom: nav.bottom };
    });
    expect(m.brandMid, "the wordmark is level with the nav row").toBeGreaterThan(m.navTop - 4);
    expect(m.brandMid).toBeLessThan(m.navBottom + 4);
    await expect(page.locator("#site-foot").getByTestId("theme-switch")).toBeVisible();
  });

  test("the first screen names what is inside: how many documents and pages", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".band").getByTestId("help")).toContainText("14 documents (60 pages)");
  });

  test("200% text on a laptop: the page panel's buttons keep their words on one line", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "laptop layout");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/documents/2/1");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await expect(page.getByTestId("page-view")).toBeVisible();
    for (const id of ["page-prev", "page-next"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.height, `${id} is one line high`).toBeLessThanOrEqual(90);
    }
    const title = (await page.locator("#pv-title").boundingBox())!;
    expect(title.width, "the title keeps room to be read").toBeGreaterThanOrEqual(150);
  });

  test("every screen still carries the sample banner after the header change", async ({ page }) => {
    for (const s of SCREENS) { await page.goto(s.path); await expect(page.getByTestId("sample-banner")).toBeVisible(); }
  });

  test("a development run with the stand-in model is not drawn as a wall of red 'Failed', and names its model in plain words", async ({ page }) => {
    await useStandInRun(page);
    await page.goto("/report");
    await expect(page.getByTestId("marks-table")).toBeVisible();
    await expect(page.getByTestId("run-summary")).not.toContainText("fake:");
    await expect(page.getByTestId("run-summary")).toContainText("Stand-in model");
    expect(await page.locator(".report .pill.fail").count(), "red pills on a stand-in run").toBe(0);
    await expect(page.getByTestId("result-row").first().locator(".pill")).not.toHaveText(/Failed/);
  });

  test("laptop: the hand-off offer sits under the answer, in the answer's own column, and Talk to a person works from it", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "laptop layout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const aside = page.getByTestId("handoff-aside");
    await expect(aside).toBeVisible();
    const a = (await aside.boundingBox())!, t = (await page.locator(".answer-text").boundingBox())!;
    expect(Math.abs(a.x - t.x), "one left edge with the answer").toBeLessThanOrEqual(1);
    expect(a.y, "under the answer").toBeGreaterThanOrEqual(t.y + t.height - 1);
    expect(a.y + a.height, "inside the first screen").toBeLessThanOrEqual(900);
    await aside.getByRole("button", { name: "Talk to a person" }).click();
    await expect(page.getByTestId("handoff-card")).toBeVisible();
  });

  test("on a phone the hand-off aside comes after the sources, so the first source stays in view", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const aside = (await page.getByTestId("handoff-aside").boundingBox())!, src = (await page.getByTestId("source").first().boundingBox())!;
    expect(aside.y).toBeGreaterThan(src.y);
  });

  test("the number beside a quote is the same flag as the number in the answer, with no square brackets, so the two are matched by eye", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const look = (sel: string) => page.locator(sel).first().evaluate((el) => { const c = getComputedStyle(el); return { text: el.textContent, ground: c.backgroundColor, ink: c.color, corners: [c.borderTopLeftRadius, c.borderTopRightRadius] }; });
    const flag = await look("[data-testid=cite-mark]"), badge = await look(".source-n");
    expect(flag).toEqual(badge);
    expect(flag.text).toBe("1");
  });

  for (const [label, fontSize] of [["390 wide", "100%"], ["390 wide at 200% text", "200%"]] as const) {
    test(`the last thing on the Ask screen scrolls fully clear of the pinned question bar (${label})`, async ({ page, isMobile }) => {
      test.skip(!isMobile, "phone layout");
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      await page.evaluate((fs) => { document.documentElement.style.fontSize = fs; }, fontSize);
      await page.waitForTimeout(150);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const bar = document.querySelector("#composer")!.getBoundingClientRect();
        const last = [...document.querySelectorAll(".sources li, .saved-line, .conversation > *")].map((e) => e.getBoundingClientRect().bottom);
        const content = [...document.querySelectorAll("#ask-root > *:not(#composer)")].map((e) => e.getBoundingClientRect().bottom).filter((b) => b > 0);
        return { barTop: bar.top, lowest: Math.max(...last, ...content) };
      });
      expect(m.lowest, "lowest content bottom against the top of the bar").toBeLessThanOrEqual(m.barTop + 1);
    });
  }

  // WCAG 2.2 SC 2.4.11 Focus Not Obscured (Minimum), AA: a focused control is never fully hidden behind sticky content. W3C's Understanding page names sticky footers as the usual cause and scroll padding as a fix.
  for (const [label, fontSize] of [["390 wide", "100%"], ["390 wide at 200% text", "200%"]] as const) {
    test(`Tab through the answer: no focused control is fully hidden behind the pinned bar or the sticky header (WCAG 2.4.11, ${label})`, async ({ page, isMobile, browserName }) => {
      test.skip(!isMobile, "phone layout");
      // Safari does not Tab to links and buttons unless its own setting is on; Option+Tab is its way (tried here).
      const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      await page.evaluate((fs) => { document.documentElement.style.fontSize = fs; }, fontSize);
      await page.waitForTimeout(200);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByTestId("answer").focus();
      const hidden: string[] = [], reached = new Set<string>();
      let visited = 0;
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press(tab);
        await page.waitForTimeout(40);
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const box = el.getBoundingClientRect();
          const covers = (sel: string) => { const b = document.querySelector(sel); if (!b || getComputedStyle(b).position !== "sticky" && getComputedStyle(b).position !== "fixed") return false; const c = b.getBoundingClientRect(); return !b.contains(el) && box.top >= c.top - 0.5 && box.bottom <= c.bottom + 0.5 && box.left >= c.left - 0.5 && box.right <= c.right + 0.5 && box.height > 0; };
          const name = `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? "[" + el.getAttribute("data-testid") + "]" : ""} ${(el.textContent ?? "").trim().slice(0, 30)}`;
          return { name, href: el.getAttribute("href") ?? "", bar: covers("#composer"), header: covers(".topbar"), inComposer: !!el.closest("#composer"), top: box.top, bottom: box.bottom, vh: window.innerHeight };
        });
        if (!r) continue;
        visited++; reached.add(r.href);
        if (r.bar || r.header) hidden.push(`${r.name} (${r.bar ? "bar" : "header"})`);
      }
      const pad = await page.evaluate(() => { const bar = document.querySelector("#composer")!; return { pinned: getComputedStyle(bar).position === "sticky", padding: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0, height: bar.getBoundingClientRect().height }; });
      if (pad.pinned) expect(pad.padding, "scroll-padding-bottom is at least the bar's height").toBeGreaterThanOrEqual(pad.height);
      expect(visited, "the tab run reached the page's controls").toBeGreaterThan(8);
      const lastLink = await page.getByTestId("source-link").last().getAttribute("href");
      expect(reached.has(lastLink!), "focus reached the Open page link on the last source card").toBe(true);
      expect(hidden, "controls fully hidden when focused").toEqual([]);
    });
  }
});
