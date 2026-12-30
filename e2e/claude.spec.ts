import { expect, type Page } from "@playwright/test";
import { test } from "./helpers.ts";

// The demo answers with Claude Sonnet, a paid model (Hari, 2026-12-30): what a visitor sees when it cannot be asked, and who answered.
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
  for (const [name, json, words, hint, line] of [
    ["this month's money is used up", { state: "paused", back_at: "2027-01-01T00:00:00.000Z" }, MONTH, "Back on 1 January", "Paused until 1 January at 08:00"],
    ["nobody has said when it is back", { state: "paused", back_at: null }, FOR_NOW, "Paused for now", "Paused for now"],
    ["a country without Claude", { state: "elsewhere" }, ELSEWHERE, "Not available where you are", ""],
  ] as const) test(name, async ({ page }) => {
    await status(page, json); await page.goto("/");
    await expect(page.getByTestId("live-left")).toHaveText(words);
    await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.getByTestId("ask-button")).toBeDisabled();
    await expect(page.getByTestId("question-input")).toHaveAttribute("placeholder", hint);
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
      await page.unroute("**/api/status"); await page.route("**/api/status", (r) => r.abort());
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(200);
      await expect(page.getByTestId("live-left")).toHaveText(words);
      await page.unroute("**/api/status");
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
    "Your question goes to Anthropic, the company behind Claude, to be answered. Please leave out personal details.",
    "Each visitor gets 5 live questions a day, and all visitors together get 40. There is also a spending limit for each month.",
    "Live questions work only in the countries where Anthropic offers Claude. The examples work everywhere."]) await expect(main).toContainText(s);
  await expect(main).not.toContainText("a free model for this demo");
});
test("the Test report scores the model that answers now, alone, and shows the marks it misses with the reason", async ({ page }) => {
  await page.goto("/report");
  await expect(page.getByTestId("run-summary")).toContainText("Claude Sonnet 5.6");
  const heads = page.getByTestId("marks-table").getByRole("columnheader");
  await expect(heads).toHaveCount(3);
  await expect(heads.nth(2)).toContainText("Claude Sonnet 5.6");
  for (const [mark, value] of [["Cost of 1,000 questions, the answer alone", "US$24"], ["Typical answer time", "4.9 s"], ["19 of 20 answers arrive within", "14.0 s"]] as const) {
    const row = page.getByTestId("mark-row").filter({ hasText: mark });
    await expect(row).toContainText(value);
    await expect(row.getByText("Not met", { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("marks-table"), "US$1.80 over 74 questions is an average, not a typical one").not.toContainText(/typical cost/i);
  await expect(page.getByTestId("table-note")).toHaveText("Claude\u2019s cost and speed are from 74 other questions, asked eight at a time on 30 December 2026. These three marks were set for the free model that ran the demo first: a paid model costs more, and a broad question can take it two calls.".replace("\u2019", "'"));
  await expect(page.locator("main")).not.toContainText(/runs this demo|live demo runs the free model|which the live demo runs/);
});
