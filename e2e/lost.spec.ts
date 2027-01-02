// When the total or the date an answer turns on could not be confirmed, the visitor reads that before anything else (review of 31 December, A1).
import { expect, test, type Page } from "@playwright/test";
import { streamAnswers } from "./helpers.ts";

const QUOTE = "Labour 12 months", part = { text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: QUOTE, verified: true }] };
const base = { request_id: "r-1", status: "answered", parts: [part], nearest: [], model: "anthropic:claude-sonnet-5-6", live_left: 4 };
const ask = async (page: Page) => { await page.getByTestId("question-input").fill("What do I owe in total?"); await page.getByTestId("ask-button").click(); };
const WORDS = { amount: "I couldn't confirm the amount I worked out, so I'm not showing it. The figures and quotes below are checked, not the meaning.", date: "I couldn't confirm the date I worked out, so I'm not showing it. The figures and quotes below are checked, not the meaning.", main: "I couldn't confirm the main point of this answer, so I'm not showing it. The figures and quotes below are checked, not the meaning." };

test("a total that could not be confirmed is said first, with its own badge, and is not counted again below", async ({ page }) => {
  for (const [lost, words] of Object.entries(WORDS)) {
    await page.route("**/api/ask", (r) => r.fulfill({ json: { ...base, dropped: 1, lost } }));
    await page.goto("/"); await ask(page);
    await expect(page.getByTestId("lost")).toHaveText(words);
    await expect(page.getByTestId("answer-status")).toHaveText("Main point not confirmed");
    await expect(page.getByTestId("left-out")).toHaveCount(0);
    expect(await page.evaluate(() => document.querySelector(".answer-text")!.firstElementChild!.getAttribute("data-testid"))).toBe("lost");
    await page.unroute("**/api/ask");
  }
  await page.route("**/api/ask", (r) => r.fulfill({ json: { ...base, dropped: 2, lost: "amount" } }));
  await page.goto("/"); await ask(page);
  await expect(page.getByTestId("left-out")).toHaveText("I also left out one point, because I couldn't confirm it.");
});

test("what else was left out is named, not counted (31 December, part 2)", async ({ page }) => {
  const cases: [object, string][] = [
    [{ dropped: 1, left: [{ what: "date" }] }, "I left out the date I worked out, because I couldn't confirm it."],
    [{ dropped: 1, left: [{ doc_id: 2, page: 3 }] }, "I left out a point from Warranty policy, version 3 (2026), page 3, because I couldn't confirm it."],
    [{ dropped: 2, lost: "amount", left: [{ doc_id: 2, page: 3 }] }, "I also left out a point from Warranty policy, version 3 (2026), page 3, because I couldn't confirm it."],
    [{ dropped: 2, left: [{ what: "amount" }, { doc_id: 2, page: 3 }] }, "I left out the amount I worked out; and a point from Warranty policy, version 3 (2026), page 3, because I couldn't confirm them."],
    [{ dropped: 4, left: [{ what: "amount" }, { what: "amount" }, { doc_id: 2, page: 3 }, { doc_id: 2, page: 3 }] }, "I left out 2 amounts I worked out; and 2 points from Warranty policy, version 3 (2026), page 3, because I couldn't confirm them."],
    [{ dropped: 4, left: [{ doc_id: 2, page: 1 }, { doc_id: 2, page: 2 }, { doc_id: 2, page: 3 }, { doc_id: 1, page: 1 }] }, "I left out 4 points, because I couldn't confirm them."],
  ];
  for (const [body, words] of cases) {
    await page.route("**/api/ask", (r) => r.fulfill({ json: { ...base, ...body } }));
    await page.goto("/"); await ask(page);
    await expect(page.getByTestId("left-out")).toHaveText(words);
    await page.unroute("**/api/ask");
  }
});

test("while the answer arrives, the line stands above the points, once, and a screen reader hears it once and first", async ({ page }) => {
  await page.goto("/");
  const s = await streamAnswers(page);
  await ask(page);
  await s.send({ event: "lost", what: "date" });
  await expect(page.getByTestId("lost")).toHaveText(WORDS.date);
  await s.send({ event: "point", part });
  await expect(page.locator(".point")).toHaveCount(1);
  await s.send({ event: "end", http: 200, body: { ...base, dropped: 1, lost: "date" } });
  await expect(page.getByTestId("answer-status")).toHaveText("Main point not confirmed");
  await expect(page.getByTestId("lost")).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelector(".answer-text")!.firstElementChild!.getAttribute("data-testid"))).toBe("lost");
  const heard = await page.getByTestId("announce").locator("p").allTextContents();
  expect(heard[0]).toBe(WORDS.date); expect(heard.filter((t) => t === WORDS.date)).toHaveLength(1);
});
