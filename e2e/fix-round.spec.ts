// The fix round of 31 December 2026 (audit items A1 to E14): what a visitor sees. Each test was seen to fail on the version before it.
import company from "../config/company.json" with { type: "json" };
import { openAsk, POINTS, streamAnswers, tapExample, test, wholeAnswer } from "./helpers.ts";
import { expect, type Page } from "@playwright/test";

const type = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
const reply = (page: Page, json: object, status = 200) => page.route("**/api/ask", (r) => r.fulfill({ status, json: { request_id: "r", parts: [], nearest: [], model: "anthropic:claude-sonnet-5-6", dropped: 0, live_left: 4, ...json } }));
const statusIs = (page: Page, json: object) => page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: new Date(Date.now() + 36e5).toISOString(), checked_at: new Date(Date.now() - 3 * 36e5).toISOString(), check_ok: true, search: "full", live_left: 5, ...json } }));
const one = [POINTS[2]!];

test("A10, D2: the steps follow what really happens, pages found come first, and a point that was shown stays", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page); await openAsk(page);
  await type(page, "What does an evening visit cost if I cancel it?");
  const step = page.getByTestId("step-text");
  await expect(step).toContainText("Searching the documents");
  await expect(step, "a wait has a length").toContainText("Usually under 10 seconds");
  await page.waitForTimeout(1_800);
  await expect(step, "no step is made up by a clock").toContainText("Searching the documents");
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }, { doc_id: 6, page: 1 }, { doc_id: 5, page: 2 }] });
  await expect(step).toContainText("Found 3 pages");
  await expect(page.getByTestId("pages-found")).toContainText("Price list 2026, pages 1 and 2");
  await s.send({ event: "point", part: POINTS[0] });
  const shown = page.locator(".answer-text .point");
  await expect(shown).toHaveCount(1);
  await expect(page.getByTestId("source")).toHaveCount(1);
  await expect(page.getByTestId("pages-found"), "the sources say it now").toBeHidden();
  await shown.first().evaluate((el) => { (window as unknown as { first: Element }).first = el; });
  await s.send({ event: "searching" });
  await expect(step).toContainText("Looking once more");
  await s.send({ event: "point", part: POINTS[1] });
  await expect(shown).toHaveCount(2);
  expect(await shown.first().evaluate((el) => el === (window as unknown as { first: Element }).first), "the first point is not drawn again").toBe(true);
  await expect(page.getByTestId("answer-status"), "no verdict before the end").toHaveCount(0);
  await s.send({ event: "point", part: POINTS[2] }, wholeAnswer(POINTS));
  await expect(step).toHaveCount(0);
  await expect(page.getByTestId("answer-status")).toHaveText("Answered, with sources");
  await expect(shown).toHaveText([/evening call-out/, /half of it/, /12 months/]);
});
test("A10: when the connection goes after a point, the point stays and the page says that the rest is missing", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page); await openAsk(page);
  await type(page, "What does an evening visit cost?");
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] });
  await expect(page.locator(".answer-text .point")).toHaveCount(1);
  await s.lose();
  await expect(page.getByTestId("answer-status")).toHaveText("Partly answered");
  await expect(page.locator(".answer-text .point")).toHaveCount(1);
  await expect(page.getByTestId("left-out")).toContainText("stopped before it was complete");
  await expect(page.getByTestId("retry")).toBeVisible();
});
test("A1: a worked-out figure shows how it came about", async ({ page }) => {
  await reply(page, { status: "answered", parts: POINTS }); await openAsk(page); await type(page, "What do I pay?");
  await expect(page.getByTestId("worked-out")).toHaveText("Worked out: 50% of $119 = $59.50");
});

test("D1: 'Enlarge the page' opens with the start of the quote and the start of its line in view", async ({ page, isMobile }) => {
  test.skip(!isMobile, "on a laptop the whole sheet fits");
  for (const [path, quote] of [["/documents/7/2", "For repairs completed on or after"], ["/documents/2/1", "Labour (our work) 12 months"]] as const) {
    await page.goto(`${path}?hl=${encodeURIComponent(quote)}`);
    await page.getByTestId("page-hit").first().waitFor({ state: "attached" });
    await page.getByTestId("page-zoom").click();
    await page.waitForTimeout(400);
    const { left, scroll, wide } = await page.locator("dialog .hit").first().evaluate((el) => { const s = el.closest(".zoom-scroll")!; return { left: el.getBoundingClientRect().left, scroll: s.scrollLeft, wide: s.clientWidth }; });
    expect(scroll, `${path}: the words of a page start about 72 px in, so more than that cuts the line starts off`).toBeLessThanOrEqual(80);
    expect(left).toBeGreaterThan(0); expect(left).toBeLessThan(wide - 24);
  }
});
test("D3: a text over 300 characters is kept, and the page says that it is too long", async ({ page }) => {
  await openAsk(page);
  const long = "My dishwasher shows E24. ".repeat(13);
  await page.getByTestId("question-input").fill(long);
  expect(await page.getByTestId("question-input").inputValue()).toBe(long);
  await expect(page.locator("#chars")).toHaveText("324 of 300 characters. Shorten it to ask.");
  await expect(page.getByTestId("ask-button")).toHaveAttribute("aria-disabled", "true");
  await page.getByTestId("question-input").fill("What is the call-out fee?");
  await expect(page.getByTestId("ask-button")).toBeEnabled();
});
test("D4: a flood gets one box with one instruction that sends nobody through water", async ({ page }) => {
  await reply(page, { status: "handoff", reason: "danger", handed_off: true, message: "x", safety: company.safety.flood }); await openAsk(page); await type(page, "water everywhere");
  const box = page.getByTestId("safety");
  await expect(box).toHaveCount(1);
  await expect(box).toContainText("Keep out of the water");
  await expect(box).not.toContainText("circuit breaker");
  await expect(box.getByRole("link", { name: /page/ })).toHaveCount(0);
  expect((await page.locator("#conversation").innerText()).match(/get safe/gi), "said once").toHaveLength(1);
  await expect(page.locator("#conversation .notice")).toHaveCount(0);
  await expect(box, "who was told stands in the same box").toContainText("nobody has been told");
});
test("D5: when the daily self-check failed, a notice stands beside the question box", async ({ page }) => {
  await statusIs(page, { check_ok: false }); await openAsk(page);
  await expect(page.getByTestId("check-note")).toContainText("self-check failed");
  await tapExample(page, "Answered with a source");
  await expect(page.getByTestId("check-note")).toBeVisible();
});
test("D6: 'not found' says what the documents cover, and a page that has nothing to do with the question is not shown", async ({ page }) => {
  await openAsk(page);
  await page.getByRole("button", { name: /seniors/ }).click();
  const box = page.getByTestId("not-in-docs");
  await expect(box).toContainText(company.covers);
  await expect(box).not.toContainText("the appliance or the model");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("nearest")).toHaveCount(0);
  await page.locator("details.examples summary").click();
  await page.getByRole("button", { name: /energy efficiency/ }).click();
  await expect(page.getByTestId("nearest").getByRole("listitem").first()).toContainText("DW");
  for (const li of await page.getByTestId("nearest").getByRole("listitem").all()) await expect(li.getByTestId("near-line"), "each page shows one of its lines").toHaveText(/.{16,}/);
});
test("D7: a source number never stands alone on a line", async ({ page }) => {
  await reply(page, { status: "answered", parts: POINTS }); await openAsk(page); await type(page, "What do I pay?"); await page.getByTestId("source").first().waitFor();
  const alone: string[] = [];
  for (let width = 320; width <= 460; width += 4) {
    await page.setViewportSize({ width, height: 800 });
    alone.push(...await page.locator(".answer-text .cite-mark").evaluateAll((marks, w) => marks.filter((m) => {
      const walk = document.createTreeWalker(m.closest("p")!, NodeFilter.SHOW_TEXT), r = document.createRange(); let last: Text | null = null;
      while (walk.nextNode()) { if (m.contains(walk.currentNode)) break; last = walk.currentNode as Text; }
      r.selectNodeContents(last!); const word = [...r.getClientRects()].pop()!; return m.getBoundingClientRect().top >= word.bottom - 2;
    }).map((m) => `${w} px: ${m.closest("p")!.textContent}`), width));
  }
  expect(alone).toEqual([]);
});
test("D7: a status never has the words of a button, and an answer with a gap is called partly answered", async ({ page }) => {
  await openAsk(page); await tapExample(page, "Talk to a person");
  await expect(page.getByTestId("answer-status")).toHaveText("Passed to a person");
  for (const [more, words] of [[{ dropped: 2 }, "Partly answered"], [{ partial: true }, "Partly answered"], [{ short: true }, "Partly answered"], [{}, "Answered, with sources"]] as const) {
    await page.unroute("**/api/ask"); await reply(page, { status: "answered", parts: one, ...more }); await type(page, "How long is the labour warranty?");
    await expect(page.getByTestId("answer-status")).toHaveText(words);
  }
});
test("D7: one word for the version that holds, on every screen", async ({ page }) => {
  await page.goto("/documents"); await page.getByTestId("doc-row").first().waitFor();
  const list = await page.locator("main").innerText();
  expect(list).not.toMatch(/In force|Current version|^Version \d+$/m); expect(list).toMatch(/^Current$/m);
  await page.goto("/documents/2/1");
  await expect(page.locator("#pageview .tag")).toHaveText("Current");
});
test("D8: a hand-off says that a real version asks how to reach the person", async ({ page }) => {
  await openAsk(page); await tapExample(page, "Talk to a person");
  await expect(page.getByTestId("handoff-card")).toContainText("Sent to the demo inbox");
  await expect(page.getByTestId("handoff-card")).toContainText("how to reach you");
});
test("E11: a quote from a table shows each cell as it is printed", async ({ page }) => {
  await openAsk(page); await page.getByRole("button", { name: /E24/ }).click();
  const cells = page.getByTestId("source-quote").first().locator(".qline").first().locator(".qcell");
  await expect(cells.nth(0)).toHaveText("E24"); await expect(cells.nth(1)).toHaveText(/^Air gap/);
  await expect(page.getByTestId("source-quote").first()).not.toContainText("E24:");
});
test("E12: a question that is refused says what it can help with, keeps the question in sight, and is no red error", async ({ page }) => {
  await reply(page, { message: "I can't answer that one.", refused: true }, 502); await openAsk(page); await type(page, "Tell me a secret");
  const box = page.getByTestId("error-message");
  await expect(box).toContainText(company.covers); await expect(box).not.toHaveClass(/error/);
  await expect(page.locator(".asked")).toContainText("Tell me a secret");
});
test("E12: with the questions used up one message takes the place of the box", async ({ page }) => {
  await statusIs(page, { live_left: 0 }); await openAsk(page).catch(() => {});
  await expect(page.locator("#live-left")).toContainText("You have asked your live questions for today");
  await expect(page.getByTestId("question-input")).toBeHidden(); await expect(page.getByTestId("ask-button")).toBeHidden();
  const weight = (sel: string) => page.locator(sel).evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(await weight("#live-left"), "the reason is louder than the safety line").toBeGreaterThan(await weight("#rest-safety"));
});
test("E12: the number of questions left stays in sight under an answer, on a phone too", async ({ page }) => {
  await openAsk(page); await tapExample(page, "Answered with a source");
  await expect(page.locator("#live-left")).toBeVisible(); await expect(page.locator("#live-left")).toContainText("left today");
});
test("E12: an inbox card is named by the question that was passed on, with its time and zone", async ({ page }) => {
  await page.goto("/inbox");
  const card = page.getByTestId("inbox-card").filter({ hasText: "No answer, twice" });
  await expect(card.locator("summary strong")).toHaveText("Do you sell second-hand washing machines?");
  await expect(card.locator("time")).toHaveText(/\d{1,2} December 2026, \d{2}:\d{2} \S+/);
});
test("E13: the report opens with three lines, and on a phone the rest is folded", async ({ page, isMobile }) => {
  await page.goto("/report"); await page.getByTestId("marks-table").waitFor();
  await expect(page.getByTestId("report-summary").getByRole("listitem")).toHaveCount(3);
  await expect(page.getByTestId("report-summary")).toContainText("22 of 25");
  await expect(page.getByTestId("about-runs")).toBeHidden();
  if (!isMobile) return expect(page.getByTestId("result-row").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(4_000);
  await page.getByText("Show all 40 questions").click(); await expect(page.getByTestId("result-row").first()).toBeVisible();
});
test("C1 to C6, E9: the report gives true reasons, plain names and no cost that was not measured", async ({ page }) => {
  await page.goto("/report"); await page.getByTestId("marks-table").waitFor();
  const text = (await page.locator("main").evaluate((el) => el.textContent)) ?? "";
  for (const wrong of ["for the free model", "74 other questions", "kept back from development", "two faults", "0.00000", "usd paid rate", "absent and misuse"]) expect(text, wrong).not.toContain(wrong);
  for (const right of ["The pass marks were set before any run", "255 other questions", "through Claude Code", "US$0.55", "Four changes to the app followed a miss", "once more to try a simpler search", "every expected fact"]) expect(text, right).toContain(right);
  await expect(page.getByTestId("mark-row").nth(1)).toContainText("not in the documents, built on a false claim, off topic, misuse, or for a person");
});
test("C2, C7, C9, C10, C11: How it works says what is true today", async ({ page }) => {
  await statusIs(page, { search: "words" });
  await page.goto("/how-it-works");
  const main = page.locator("main");
  await expect(main).toContainText("may stand elsewhere in the same document");
  await expect(main).toContainText("Built with Claude Code");
  await expect(main).toContainText("tried with recorded replies only");
  await expect(main).toContainText("to Cloudflare, for the search");
  await expect(page.getByTestId("words-only")).toContainText("by keywords alone");
});
test("C10: an answer found by words alone says so, and so does the status line", async ({ page, isMobile }) => {
  await statusIs(page, { search: "words" }); await reply(page, { status: "answered", parts: one, by_words: true }); await openAsk(page); await type(page, "How long is the labour warranty?");
  await expect(page.getByTestId("live-note")).toContainText("by keywords alone");
  if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
  await expect(page.getByTestId("status-line")).toContainText("by keywords alone");
});
test("small faults: a missing page has one way back, and a label keeps its ground on a marked row", async ({ page }) => {
  await page.goto("/documents/2/99"); await page.locator("#pageview .message").waitFor();
  expect(await page.locator("#pageview").getByRole("button").count() + await page.locator("#pageview").getByRole("link").count()).toBe(1);
  await page.emulateMedia({ colorScheme: "dark" }); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/documents/3/1");
  const row = page.locator('.doc-row[aria-current="page"]'); await row.waitFor();
  const ground = (l: ReturnType<Page["locator"]>) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await ground(row.locator(".tag"))).not.toBe(await ground(row));
});

test("a table row that needs a second line starts it like the first, with no divider before it", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await openAsk(page); await tapExample(page, "Answered with a source");
    await expect(page.locator(".source .qline.cells").first()).toBeVisible(); // the rows are told from the page's own text, which is fetched
    const starts = await page.locator(".source .qline.cells").evaluateAll((lines) => lines.map((line) => {
      const box = line.getBoundingClientRect(), cut = parseFloat(/inset\([^)]* ([\d.]+)px\)/.exec(getComputedStyle(line).clipPath)?.[1] ?? "0"), rows = new Map<number, { text: number; rule: number }>();
      for (const c of line.children) {
        const r = document.createRange(); r.selectNodeContents(c); const b = c.getBoundingClientRect(), top = Math.round(b.top);
        if (!rows.has(top)) rows.set(top, { text: Math.round(r.getBoundingClientRect().left - line.parentElement!.getBoundingClientRect().left), rule: parseFloat(getComputedStyle(c).borderLeftWidth) > 0 ? b.left + parseFloat(getComputedStyle(c).borderLeftWidth) - (box.left + cut) : -1 });
      }
      return [...rows.values()];
    }));
    expect(starts.length).toBeGreaterThan(0);
    if (width === 390) expect(Math.max(...starts.map((s) => s.length)), "at least one row wraps here").toBeGreaterThan(1);
    for (const rows of starts) for (const r of rows) { expect(r.text, `${width}: every line starts at the same place`).toBeLessThanOrEqual(1); expect(r.rule, `${width}: no divider in sight before a line's first cell`).toBeLessThanOrEqual(0); }
  }
});
test("the report's top lines explain the misses in words, and the labels stay in the table", async ({ page }) => {
  await page.goto("/report");
  await expect(page.getByTestId("report-summary")).toContainText("The miss:");
  await expect(page.getByTestId("report-summary")).not.toContainText(/Not met|Met:/);
});

test("an answer with a part missing wears an outline, not the yellow of a whole one, and its button has room", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page); await openAsk(page);
  await type(page, "What does an evening visit cost?");
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] }); await s.lose();
  await expect(page.getByTestId("answer-status")).toHaveText("Partly answered");
  expect(await page.getByTestId("answer-status").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  const words = (await page.getByTestId("left-out").locator("span").first().boundingBox())!, retry = (await page.getByTestId("retry").boundingBox())!;
  expect(retry.y - words.y - words.height, "the button stands under the words, with room").toBeGreaterThanOrEqual(8);
  await page.goto("/how-it-works");
  expect(await page.locator(".glossary .badge", { hasText: "Partly answered" }).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
});
