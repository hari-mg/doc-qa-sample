// The reviewer's third list and two notes after it (31 December 2026): what a visitor sees.
import { expect, test, type Page } from "@playwright/test";
import { openAsk } from "./helpers.ts";
import company from "../config/company.json" with { type: "json" };

const cite = (n: number) => ({ chunk_id: `C${n}`, doc_id: [2, 5, 6, 1, 7, 9][n]!, page: 1, quote: `Labour line ${"abcdef"[n]} of the page`, verified: true });
const point = (text: string, n = 4) => ({ text, citations: Array.from({ length: n }, (_, i) => cite(i)) });
const base = { request_id: "r-1", status: "answered", dropped: 0, nearest: [], model: "anthropic:claude-sonnet-5-6", live_left: 4 };
const reply = async (page: Page, json: object, status = 200) => { await page.unroute("**/api/ask"); await page.route("**/api/ask", (r) => r.fulfill({ status, json })); };
const ask = async (page: Page, q = "What do I owe in total?") => { await openAsk(page); await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };

test("at 200% text, four source numbers after a long word stay inside the page, and the first one with its word", async ({ page }) => {
  await reply(page, { ...base, parts: [point("The deposit is paid in four monthly instalments."), point("The whole call-out fee is nonrefundable."), point("You pay $142.50."), point("The labour is worked out as 90 minutes × $95 per hour = $142.50."), point("It is a fridgefreezercombo.", 6)] });
  for (const width of [320, 390]) for (const size of ["100%", "200%"]) {
    await page.setViewportSize({ width, height: 800 });
    await ask(page); await page.getByTestId("answer").waitFor();
    await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, size);
    const bad = await page.locator(".answer-text .point").evaluateAll((ps, wide) => ps.flatMap((p) => {
      const out: string[] = [], marks = [...p.querySelectorAll<HTMLElement>(".cite-mark")], name = p.textContent!.slice(0, 40);
      for (const m of marks) if (m.getBoundingClientRect().right > wide - 8) out.push(`${name}: number ${m.textContent} ends at ${Math.round(m.getBoundingClientRect().right)}`);
      const range = document.createRange(), first = p.querySelector(".keep-first")!, words = document.createTreeWalker(first, NodeFilter.SHOW_TEXT); let last: Text | null = null; while (words.nextNode()) if (!marks.some((m) => m.contains(words.currentNode)) && words.currentNode.textContent!.trim()) last = words.currentNode as Text;
      range.setStart(last!, last!.length - 1); range.setEnd(last!, last!.length);
      const a = range.getBoundingClientRect(), b = marks[0]!.getBoundingClientRect(); const room = (p as HTMLElement).clientWidth, one = first.cloneNode(true) as HTMLElement; one.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;max-width:none"; p.append(one); const wide1 = one.getBoundingClientRect().width; one.remove();
      if (wide1 <= room && (b.top > a.bottom || b.bottom < a.top)) out.push(`${name}: its first number is on another line`);
      return out;
    }), width); // the set width: a phone's own window grows with what runs over
    expect(bad, `${width} wide, ${size}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} wide, ${size}`).toBeLessThanOrEqual(width);
  }
});

test("a date that could not be confirmed is said once, not again below the points", async ({ page }) => {
  const parts = [point("Usually not: the 12 months have already run out.", 1)];
  await reply(page, { ...base, parts, dropped: 2, lost: "date", left: [{ what: "date" }] }); await ask(page);
  await expect(page.getByTestId("lost")).toContainText("the date I worked out");
  await expect(page.getByTestId("left-out")).toHaveCount(0);
  await reply(page, { ...base, parts, dropped: 3, lost: "date", left: [{ what: "date" }, { doc_id: 2, page: 3 }] }); await ask(page);
  await expect(page.getByTestId("left-out")).toHaveText("I also left out a point from Warranty policy, version 3 (2026), page 3, because I couldn't confirm it.");
  await reply(page, { ...base, parts, dropped: 2, lost: "date", left: [{ what: "amount" }] }); await ask(page);
  await expect(page.getByTestId("left-out")).toHaveText("I also left out the amount I worked out, because I couldn't confirm it.");
});

test("a danger word when no live question is left: the reply is marked \"Safety first\", and says nothing about who was told", async ({ page }) => {
  let refused = false;
  await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: "2026-12-31T00:00:00.000Z", live_left: refused ? 0 : 5, checked_at: null, check_ok: null } }));
  await page.route("**/api/ask", (r) => { refused = true; return r.fulfill({ status: 429, json: { message: "x", live_left: 0, back_at: "2026-12-31T00:00:00.000Z", safety: company.safety.danger } }); });
  await ask(page, "What does a burnt cable cost to repair?");
  await expect(page.getByTestId("safety")).toBeVisible();
  await expect(page.getByTestId("answer-status")).toHaveText("Safety first");
  await expect(page.locator("main")).not.toContainText("nobody has been told");
});

test("a sum says how the visitor's own words were read, inside its column", async ({ page }) => {
  const sum = "24 December 2025 + 12 months = 24 December 2026, taking “the evening before christmas last year” as 24 December 2025";
  await reply(page, { ...base, parts: [{ ...point("Labour is covered until 24 December 2026.", 1), sums: [sum] }] });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 }); await ask(page, "Fixed the evening before christmas last year, still covered?");
    const line = page.getByTestId("worked-out"); await expect(line).toContainText(sum);
    expect(await line.evaluate((el) => { const a = el.getBoundingClientRect(), b = el.closest(".answer-text")!.getBoundingClientRect(); return a.right <= b.right + 0.5 && el.scrollWidth <= el.clientWidth + 1; }), `${width} wide`).toBe(true);
  }
});

test("Enter that picks a word of a suggestion keyboard does not send the question", async ({ page, isMobile }) => {
  test.skip(isMobile, "on a phone Enter never sends");
  let asked = 0; await page.route("**/api/ask", (r) => { asked++; return r.fulfill({ json: { ...base, parts: [point("Yes.", 1)] } }); });
  await openAsk(page); const box = page.getByTestId("question-input"); await box.fill("修理の保証は");
  // Chrome and Firefox say isComposing; Safari ends the composing first and sends key code 229.
  const press = (init: object) => box.evaluate((el, i) => { const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...i }); el.dispatchEvent(e); }, init);
  await press({ isComposing: true }); await press({ keyCode: 229 }); await page.waitForTimeout(200);
  expect(asked).toBe(0); await expect(box).toHaveValue("修理の保証は");
  await box.press("Enter"); await expect(page.getByTestId("answer")).toBeVisible(); expect(asked).toBe(1);
});
