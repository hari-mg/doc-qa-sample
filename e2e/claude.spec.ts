import { expect, type Page } from "@playwright/test";
import { test } from "./helpers.ts";

// The demo answers with Claude Sonnet, a paid model (agreed 2026-12-30): what a visitor sees when it cannot be asked, and who answered.
const base = { request_id: "r", parts: [], model: "anthropic:claude-sonnet-5-6", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 0, latency_ms: 5, live_left: 4 };
const part = { text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months, from the date the repair is completed", verified: true }] };
const status = (page: Page, json: object) => page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: "2026-12-31T00:00:00.000Z", live_left: 5, checked_at: null, check_ok: null, ...json } }));
const reply = (page: Page, json: object, code = 200) => page.route("**/api/ask", (r) => r.fulfill({ status: code, json }));
const ask = async (page: Page, q = "How long is the warranty?") => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
const ELSEWHERE = "No live questions where you are. Claude, the AI model that answers, is offered only in certain countries. The examples still work.";
const MONTH = "This month's live questions are used up. They are back on 1 January at 08:00 your time. The examples still work.";
const FOR_NOW = "Live questions are paused for now. The examples still work.";

test.describe("the box at rest", () => {
  test.use({ timezoneId: "Asia/Singapore" });
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-20T04:00:00Z")); });
  for (const [name, json, words, line] of [
    ["this month's money is used up", { state: "paused", back_at: "2027-01-01T00:00:00.000Z" }, MONTH, "Paused until 1 January at 08:00"],
    ["nobody has said when it is back", { state: "paused", back_at: null }, FOR_NOW, "Paused for now"],
    ["a country without Claude", { state: "elsewhere" }, ELSEWHERE, ""],
  ] as const) test(name, async ({ page }) => {
    await status(page, json); await page.goto("/");
    await expect(page.getByTestId("live-left")).toHaveText(words);
    await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.getByTestId("ask-button")).toBeDisabled();
    await expect(page.getByTestId("status-line")).toHaveText(line);
    await expect(page.locator("#rest-safety")).toBeVisible();
    await page.getByTestId("example").first().click();
    await expect(page.getByTestId("answer")).toBeVisible();
    await expect(page.getByTestId("ask-live")).toBeHidden();
    await expect(page.getByTestId("live-left")).toHaveText(words);
  });
  for (const [name, code, body, words] of [
    ["money", 503, { message: "x", paused: true, reason: "money", back_at: null }, FOR_NOW],
    ["money, with a day", 503, { message: "x", paused: true, reason: "money", back_at: "2027-01-01T00:00:00.000Z" }, MONTH],
    ["country", 403, { message: "x", elsewhere: true }, ELSEWHERE],
  ] as const) test(`found out by asking: ${name}`, async ({ page }) => {
    let asked = false;
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: asked ? ("elsewhere" in body ? "elsewhere" : "paused") : "ok", back_at: asked && "back_at" in body ? body.back_at : "2026-12-21T00:00:00.000Z", live_left: 5, checked_at: null, check_ok: null } }));
    await page.route("**/api/ask", (r) => { asked = true; return r.fulfill({ status: code, json: body }); });
    await page.goto("/"); await ask(page);
    await expect(page.getByTestId("live-left")).toHaveText(words);
    await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.getByTestId("question-input")).toHaveValue("How long is the warranty?");
    await expect(page.locator("#conversation")).toBeEmpty();
  });
  test("a lost status check does not wake it, for a country or for used-up money", async ({ page }) => {
    for (const [json, words] of [[{ state: "elsewhere" }, ELSEWHERE], [{ state: "paused", back_at: null }, FOR_NOW]] as const) {
      await status(page, json); await page.goto("/");
      await expect(page.getByTestId("live-left")).toHaveText(words);
      await page.route("**/api/status", (r) => r.abort()); // laid over the first one: with that one taken away first, a request on its way could reach the real server, which wakes the box (seen once, 2026-12-31)
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(200);
      await expect(page.getByTestId("live-left")).toHaveText(words);
    }
  });
  test("danger in a country without Claude: the safety line stays on the screen", async ({ page }) => {
    let asked = false;
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: asked ? "elsewhere" : "ok", back_at: "2026-12-21T00:00:00.000Z", live_left: 5, checked_at: null, check_ok: null } }));
    await page.route("**/api/ask", (r) => { asked = true; return r.fulfill({ status: 403, json: { message: "x", elsewhere: true, safety: { text: "Stop using it and call.", doc_id: 14, page: 1 } } }); });
    await page.goto("/"); await ask(page, "What does it cost to replace a burnt cable?");
    await expect(page.getByTestId("safety")).toBeVisible();
    await expect(page.getByTestId("live-left")).toHaveText(ELSEWHERE);
  });
});

test("a live answer names Claude, and nothing calls it free", async ({ page }) => {
  await status(page, {}); await reply(page, { ...base, status: "answered", parts: [part], dropped: 0 });
  await page.goto("/"); await ask(page);
  await expect(page.getByTestId("live-note")).toHaveText("Answered live by Claude Sonnet 5.6.");
});
test("a refusal by the model: its own words, and no button to send the same question again", async ({ page }) => {
  await status(page, {}); await reply(page, { message: "I can't answer that question. Ask another one, or try an example.", refused: true }, 502);
  await page.goto("/"); await ask(page);
  await expect(page.getByTestId("error-message")).toContainText("I can't answer that question.");
  await expect(page.getByTestId("retry")).toHaveCount(0);
});
test("an answer cut short for its length says so, not that the pages fall short", async ({ page }) => {
  await status(page, {}); await reply(page, { ...base, status: "answered", parts: [part], dropped: 0, short: true });
  await page.goto("/"); await ask(page);
  await expect(page.getByTestId("left-out")).toHaveText("This is the short version. Ask about one part to get more.");
});
test("How it works says who answers, where the question goes, and every limit", async ({ page }) => {
  await page.goto("/how-it-works");
  const main = page.locator("main");
  for (const s of ["The live answers come from Claude Sonnet 5.6, a paid model from Anthropic.",
    "Your question goes to Anthropic, the company behind Claude, to be answered, and to Cloudflare, for the search. Please leave out personal details.",
    "Each visitor gets 5 live questions a day, and all visitors together get 40. There is also a spending limit for each month.",
    "Live questions work only in the countries where Anthropic offers Claude. The examples work everywhere."]) await expect(main).toContainText(s);
  await expect(main).not.toContainText("a free model for this demo");
});
test("the Test report scores the model that answers now, alone; cost, speed and log entries stand under the table, and how they were measured is folded", async ({ page }) => {
  await page.goto("/report");
  await expect(page.getByTestId("run-summary")).toContainText("Claude Sonnet 5.6");
  const heads = page.getByTestId("marks-table").getByRole("columnheader");
  await expect(heads).toHaveCount(3);
  await expect(heads.nth(2)).toContainText("Claude Sonnet 5.6");
  await expect(page.getByTestId("marks-table").getByText("Not met", { exact: true })).toHaveCount(2);
  await expect(page.getByTestId("table-note")).toHaveText("Claude takes 4.5 seconds for a typical answer and 10.1 seconds or less for 19 of 20, without the search. 1,000 questions cost about US$22. Measured on 255 other questions on 2 January 2027. These missed their pass marks (4 seconds, 8 seconds, US$0.55), and the rows were taken out that day. So was the row on log entries: 80 of 80 were complete on 31 December 2026, on the version before this one.");
  const about = page.getByTestId("about-runs");
  await expect(about).toContainText("The questions for cost and speed were known from development and asked once each, four at a time, through Claude Code on a Mac. The cost is worked out from the tokens at Anthropic's price. The pass marks were set before any run. The cost mark was set while a free model ran the demo, and a paid one costs more. Most of the slow answers needed a second call.");
  await expect(about).toContainText("The search adds about US$0.02 to the cost of 1,000 questions, and hosting is extra. On Gemma 4, the free model that the demo used before, 1,000 questions would cost about US$0.37 at its paid rate, search included, as measured on 30 December 2026.");
  const said = (await page.locator("main").evaluate((el) => el.textContent))!;
  for (const once of ["US$22", "4.5 seconds", "10.1 seconds", "US$0.55", "80 of 80"]) expect(said.split(once).length - 1, `${once} is said once`).toBe(1);
  await expect(page.locator("main")).not.toContainText(/runs this demo|live demo runs the free model|which the live demo runs/);
});
