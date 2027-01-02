// STRICT RULE (2026-12-23): no text, icon, arrow or count crowds the edge of its
// button, field, label or box, and no dropdown shows the browser's own arrow. Measured on screenshot pixels, in every state, width and theme.
import { expect } from "@playwright/test";
import { test, THEMES } from "./helpers.ts";
import { STATES } from "./every-state.ts";
import { cut, nativeArrows, tight, type Least } from "./room.ts";

/** Least room in px: [sides, top and bottom]. */
const LEAST: Least = [
  ["select", 12, 6], ["textarea", 10, 6], [".segments span", 8, 6], [".example", 10, 6], [".btn, .menu-button, .drawer-close", 10, 6],
  [".tag, .badge, .pill.fail, .example-label", 11, 3], [".cite-mark, .source-n", 5, 4], [".message, .notice, .card, .steps, .convo li", 10, 8],
];
test.use({ deviceScaleFactor: 1 }); // one picture pixel to one px

for (const state of STATES) test(`room inside every control: ${state.name}`, async ({ page, isMobile }) => {
  test.skip(state.on === (isMobile ? "laptop" : "phone"), "this state belongs to the other layout");
  test.setTimeout(60_000);
  const widths = isMobile ? [320, 390, 768] : [960, 1024, 1280, 1440, 1920], bad: string[] = [];
  await page.setViewportSize({ width: widths[0]!, height: 844 });
  await state.go(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    // A window tall enough to hold the whole screen, so nothing is left unmeasured below the fold.
    const height = await page.evaluate(() => Math.min(5000, Math.max(844, ...[document.documentElement, ...document.querySelectorAll<HTMLElement>(".pv-scroll")].map((e) => e.scrollHeight + 200))));
    await page.setViewportSize({ width, height });
    for (const colorScheme of THEMES) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.waitForTimeout(60);
      bad.push(...(await cut(page, LEAST)).map((b) => `${width} ${colorScheme}: ${b}`));
      bad.push(...(await tight(page, () => page.screenshot(), LEAST)).map((b) => `${width} ${colorScheme}: ${b}`));
    }
    expect(await nativeArrows(page), "a dropdown with the browser's own arrow").toEqual([]);
  }
  expect(bad).toEqual([]);
});
test("the check itself sees a crowded control and a browser arrow", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const b = document.createElement("button"), s = document.createElement("select");
    b.className = "btn"; b.id = "crowded"; b.textContent = "Crowded"; b.style.cssText = "position:fixed;top:0;left:0;z-index:99;padding:0 2px;min-height:0;line-height:1";
    s.id = "plain"; s.innerHTML = "<option>One</option>"; document.body.append(b, s);
  });
  expect((await tight(page, () => page.screenshot(), LEAST)).filter((x) => x.includes("Crowded"))).toHaveLength(1);
  expect(await nativeArrows(page)).toEqual(["plain"]);
  await page.evaluate(() => { const box = document.createElement("div"), b = document.getElementById("crowded")!; box.style.cssText = "position:fixed;top:0;left:0;width:30px;height:60px;overflow:hidden;z-index:99"; document.body.append(box); box.append(b); b.style.position = "static"; });
  expect((await cut(page, LEAST)).filter((x) => x.includes("Crowded"))).toHaveLength(1);
});
