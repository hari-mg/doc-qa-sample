import { expect, type Page } from "@playwright/test";
import company from "../config/company.json" with { type: "json" };
import { test, openAsk, tapExample } from "./helpers.ts";

// The page side of the retest of 2026-12-30. Each number is a row's.
const part = { text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] };
const answered = { request_id: "r-1", status: "answered", parts: [part], model: "workers-ai:@cf/google/gemma-4-26b-a4b-it", live_left: 4, dropped: 0 };
const ask = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };

test.describe("36: Back from an answer returns to the first screen", () => {
  test("an example: Back puts it away and stays in the demo, Forward brings it back", async ({ page }) => {
    await openAsk(page); await tapExample(page, "Answered with a source");
    const question = await page.getByTestId("answer").locator(".asked").textContent();
    await page.goBack();
    await expect(page.getByTestId("answer")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("example").first()).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId("answer").locator(".asked")).toHaveText(question!);
  });
  test("several questions are one step, and a page opened from the answer closes back to it first", async ({ page }) => {
    await page.route("**/api/ask", (r) => r.fulfill({ json: answered }));
    await openAsk(page); await ask(page, "First question?"); await expect(page.getByTestId("answer")).toContainText("First question?");
    await ask(page, "Second question?"); await expect(page.getByTestId("answer")).toContainText("Second question?");
    await page.getByTestId("source-link").first().click();
    await expect(page.getByTestId("page-view")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("page-view")).toBeHidden();
    await expect(page.getByTestId("answer")).toContainText("Second question?");
    await page.goBack();
    await expect(page.getByTestId("answer")).toHaveCount(0);
    await expect(page.getByTestId("question-input")).toBeVisible();
  });
  test("an example opened by its own address is where the visitor came in: Back leaves, as with any link", async ({ page }) => {
    await page.goto("/report"); await expect(page.getByTestId("marks-table")).toBeVisible();
    await openAsk(page); await tapExample(page, "Answered with a source");
    const link = page.url();
    await page.goto("/how-it-works"); await page.goto(link);
    await expect(page.getByTestId("answer")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/how-it-works/);
  });
});

test.describe("24: the safety line does not wait for the answer", () => {
  const SAFE = company.safety.danger;
  const slow = async (page: Page, end: object, status = 200) => {
    let go!: () => void; const held = new Promise<void>((r) => (go = r));
    await page.route("**/api/ask", async (r) => { await held; await r.fulfill({ status, json: end }).catch(() => {}); });
    return go;
  };
  test("it stands above the wait, then above the answer", async ({ page }) => {
    const go = await slow(page, { ...answered, safety: SAFE });
    await openAsk(page); await ask(page, "is a burning smell from my dishwasher covered");
    await expect(page.getByTestId("step-text")).toBeVisible();
    await expect(page.getByTestId("safety")).toContainText(SAFE.text);
    go();
    await expect(page.getByTestId("answer")).toContainText(part.text);
    await expect(page.getByTestId("safety")).toHaveCount(1);
    const [line, words] = await Promise.all([page.getByTestId("safety").boundingBox(), page.locator(".answer-text").boundingBox()]);
    expect(line!.y + line!.height).toBeLessThanOrEqual(words!.y);
  });
  test("it stays when the answer never comes", async ({ page }) => {
    const go = await slow(page, { message: "Something went wrong on our side." }, 502); go();
    await openAsk(page); await ask(page, "der Trockner brennt");
    await expect(page.getByTestId("retry")).toBeVisible();
    await expect(page.getByTestId("safety")).toContainText(SAFE.text);
  });
  test("an ordinary question has none", async ({ page }) => {
    await page.route("**/api/ask", (r) => r.fulfill({ json: answered }));
    await openAsk(page);
    const told = page.waitForResponse("**/api/safety");
    await ask(page, "How long is the labour warranty?"); await told;
    await expect(page.getByTestId("answer")).toBeVisible();
    await expect(page.getByTestId("safety")).toHaveCount(0);
  });
});

test("35: busy is not used up: the message says so, the box stays awake and Try again asks once more", async ({ page }) => {
  let n = 0;
  await page.route("**/api/ask", (r) => (n++ === 0 ? r.fulfill({ status: 503, json: { busy: true, message: "Many people are asking right now. Try again in a moment." } }) : r.fulfill({ json: answered })));
  await openAsk(page); await ask(page, "How long is the labour warranty?");
  await expect(page.getByTestId("limit-message")).toContainText("Many people are asking right now.");
  await expect(page.getByTestId("question-input")).toBeEnabled();
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("answer")).toContainText(part.text);
});

// The independent review of these fixes, the same day.
/** The status the server gives before the question and after it: the page asks for it again once a question was refused. */
const statusAfter = async (page: Page, after: object) => { let refused = false; await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: "2026-12-31T00:00:00.000Z", live_left: 5, checked_at: null, check_ok: null, ...(refused ? after : {}) } })); return () => { refused = true; }; };
test.describe("a danger word when live questions are used up", () => {
  const BACK = "2026-12-31T00:00:00.000Z", SAFE = company.safety.danger;
  test("the company's line stays on the screen, with what to do now; nothing says that it was passed on", async ({ page }) => {
    const used = await statusAfter(page, { live_left: 0 });
    await page.route("**/api/ask", (r) => { used(); return r.fulfill({ status: 429, json: { message: "x", live_left: 0, back_at: BACK, safety: SAFE } }); });
    await openAsk(page); await ask(page, "what does it cost to replace a burnt cable");
    await expect(page.getByTestId("limit-message")).toContainText("If this is happening now, get safe first, then call your local emergency number.");
    await expect(page.getByTestId("safety")).toContainText(SAFE.text);
    await expect(page.getByTestId("live-left")).toContainText("You have asked your live questions for today.");
    await expect(page.locator("main")).not.toContainText(/passed (this )?(on|to)/i);
  });
});
test("a question refused as used up leaves no empty step: one Back leaves the page", async ({ page }) => {
  const used = await statusAfter(page, { state: "paused" });
  await page.route("**/api/ask", (r) => { used(); return r.fulfill({ status: 503, json: { message: "x", paused: true, reason: "cap", back_at: "2026-12-31T00:00:00.000Z" } }); });
  await page.goto("/how-it-works"); await openAsk(page);
  await ask(page, "How long is the labour warranty?");
  await expect(page.getByTestId("live-left")).toContainText("used up");
  await expect.poll(() => page.evaluate(() => Boolean(history.state?.answer))).toBe(false);
  await page.goBack();
  await expect(page).toHaveURL(/how-it-works/);
});
test("the safety box has room below it, whatever stands there: measured from its frame to the next words", async ({ page }) => {
  await page.route("**/api/ask", (r) => r.fulfill({ json: { ...answered, safety: company.safety.danger } }));
  await openAsk(page); await ask(page, "is a burning smell from my dishwasher covered");
  await expect(page.getByTestId("answer")).toContainText(part.text);
  const gap = await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="safety"]')!, bottom = box.getBoundingClientRect().bottom, walk = document.createTreeWalker(box.closest('[data-testid="answer"]')!, NodeFilter.SHOW_TEXT);
    let least = Infinity;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (box.contains(n) || !n.textContent!.trim() || !(box.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) continue; const r = document.createRange(); r.selectNodeContents(n); for (const x of r.getClientRects()) if (x.width > 1) least = Math.min(least, x.top - bottom); }
    return least;
  });
  expect(gap).toBeGreaterThanOrEqual(12);
});
