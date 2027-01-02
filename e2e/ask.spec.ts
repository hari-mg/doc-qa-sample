import { expect } from "@playwright/test";
import { test, openAsk, tapExample } from "./helpers.ts";

test.describe("asking", () => {
  test("example questions return a saved answer at once with no live request, marked as saved", async ({ page }) => {
    let live = 0;
    await page.route("**/api/ask", (r) => { live++; return r.continue(); });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    // Visitor wording (design review, 2026-12-13): plain words, and no claim of a release until a release run has written one.
    // The saved answers come from the working model (made again on 2027-01-02 with the model that answers live), so the note says so, in plain words: the date and "Claude Sonnet 5.6", not the adapter's label.
    await expect(page.getByTestId("saved-note")).toHaveText("Saved example, answered by Claude Sonnet 5.6 on 2 January 2027.");
    await expect(page.getByTestId("answer")).not.toContainText(/claude-code|hand-written|saved in advance/i);
    expect(live).toBe(0);
  });
  test("the label matches the answer's origin: written for the demo until a release run produced it, then the release and model", async ({ page }) => {
    // Design review, round 3 decision: a hand-written answer must not say it was saved from the pipeline.
    // an answer written by hand for the demo (model "saved-answer"): it must not claim a release
    await page.route("**/api/examples", async (r) => {
      const res = await r.fetch(); const body = await res.json();
      for (const g of body.groups) for (const i of g.items) { i.saved.model = "saved-answer"; }
      await r.fulfill({ response: res, json: body });
    });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("saved-note")).toContainText("written for this demo");
    await expect(page.getByTestId("saved-note")).not.toContainText("answered by");
    await page.unroute("**/api/examples");
    // the same example as a release run would write it: another model name and date
    await page.route("**/api/examples", async (r) => {
      const res = await r.fetch(); const body = await res.json();
      for (const g of body.groups) for (const i of g.items) { i.saved.model = "some-model"; i.saved.release_date = "2027-01-05"; }
      await r.fulfill({ response: res, json: body });
    });
    await page.goto("/");
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("saved-note")).toHaveText("Saved example, answered by some-model on 5 January 2027.");
    await expect(page.getByTestId("saved-note")).not.toContainText("written for this demo");
  });
  test("the featured answer cites three sources, and each [n] is a tappable chip that marks its source card as active", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    expect(await page.getByTestId("source").count(), "source cards").toBeGreaterThanOrEqual(3);
    const chips = page.getByTestId("cite-mark");
    expect(await chips.count(), "chips").toBeGreaterThanOrEqual(3);
    for (const box of await chips.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; }))) expect(Math.min(box[0]!, box[1]!), "a chip is at least 24 px, the WCAG 2.2 target minimum").toBeGreaterThanOrEqual(24);
    await chips.nth(1).click();
    await expect(page.getByTestId("source").nth(1)).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("source").nth(0)).not.toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("source").nth(1)).toBeInViewport();
    await page.getByTestId("source-link").nth(2).click();
    await expect(page.getByTestId("page-view")).toBeVisible();
    await expect(page.getByTestId("source").nth(2), "the source whose page is open is the active one").toHaveAttribute("data-active", "true");
  });
  test("a saved example offers 'Ask this live' inside its answer, and that asks a real question", async ({ page }) => {
    // The examples are one tap each (round 3); the live ask moved from a second button on every chip to the answer's own note.
    await openAsk(page);
    await tapExample(page, "Not found in the documents");
    await expect(page.getByTestId("saved-note")).toBeVisible();
    await expect(page.getByTestId("ask-live"), "the button says what it spends").toHaveText(/^Ask this live \(uses 1 of your \d\)$/);
    await page.getByTestId("answer").getByTestId("ask-live").click();
    await expect(page.getByTestId("saved-note")).toHaveCount(0);
    await expect(page.getByTestId("answer")).toBeVisible();
  });
  test("answer shows its sources with page and quote, visible without a tap", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const source = page.getByTestId("source").first();
    await expect(page.locator(".slip").first().getByTestId("source-doc")).not.toBeEmpty();
    await expect(source.getByTestId("source-link")).toHaveText(/^Page \d+$/);
    await expect(source.getByTestId("source-link"), "a screen reader hears which document and which source").toHaveAccessibleName(/^Open page \d+ of .+, source \d$/);
    await expect(source.getByTestId("source-quote")).not.toBeEmpty();
    await expect(page.getByText("Sources", { exact: true }).first()).toBeVisible();
  });
  test("tapping a source opens the page with the quoted passage marked, and Back returns to the same place", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const quote = (await page.getByTestId("source-quote").first().innerText()).trim();
    // The place to come back to is where the visitor was at the moment of the tap. Playwright may scroll the link into view first, so read the position inside the click.
    // (The first version read it before the click, so on a phone it expected the position from before that scroll.)
    await page.evaluate(() => document.addEventListener("click", () => { (window as unknown as { __tapScroll: number }).__tapScroll = window.scrollY; }, { capture: true, once: true }));
    await page.getByTestId("source-link").first().click();
    const before = await page.evaluate(() => (window as unknown as { __tapScroll: number }).__tapScroll);
    await expect(page.getByTestId("page-view")).toBeVisible();
    await expect(page.getByTestId("page-text").locator("mark").first()).toBeVisible();
    expect((await page.getByTestId("page-text").locator("mark").allInnerTexts()).join(" ").replace(/\s+/g, " ")).toContain(quote.replace(/[:,]/g, "").replace(/\s+/g, " ").slice(0, 20)); // the slip sets table cells apart with a colon and commas for the eye; the page's own text has none
    await page.goBack();
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });
  test("anything scrolled to or tabbed to stays clear of the sticky question box and the top bar", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const link = page.getByTestId("source-link").first();
    await link.evaluate((el) => el.scrollIntoView({ block: "end" })); // the browser's own scroll-to-focus uses the same rule
    await link.focus();
    const covered = await link.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(hit === el || el.contains(hit));
    });
    expect(covered, "the source link sits behind another element").toBe(false);
  });
  test("the hint says each question is answered on its own, and the privacy line is shown", async ({ page }) => {
    await openAsk(page);
    await expect(page.getByTestId("one-question-hint")).toContainText(/answered on its own/i);
    await expect(page.getByTestId("privacy-line")).toContainText("Questions are kept for 30 days to improve this demo. Please don't type personal details.");
  });
  test("a live question shows progress within 300 ms, then the steps", async ({ page }) => {
    await page.route("**/api/ask", async (r) => { await new Promise((x) => setTimeout(x, 800)); await r.fulfill({ json: { request_id: "r", status: "not_in_documents", parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 800 } }); });
    await openAsk(page);
    await page.getByTestId("question-input").fill("Do you offer a seniors' discount?");
    const t0 = Date.now();
    await page.getByTestId("ask-button").click();
    await expect(page.getByTestId("step-text")).toContainText("Searching the documents");
    expect(Date.now() - t0).toBeLessThan(300 + 150);
  });
  test("double click sends one request", async ({ page }) => {
    let n = 0;
    await page.route("**/api/ask", async (r) => { n++; await r.fulfill({ json: { request_id: "r", status: "not_in_documents", parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 } }); });
    await openAsk(page);
    await page.getByTestId("question-input").fill("Do you offer a seniors' discount?");
    await page.getByTestId("ask-button").dblclick();
    await expect(page.getByTestId("answer")).toBeVisible();
    expect(n).toBe(1);
  });
  test("model text is shown as plain text, never as HTML", async ({ page }) => {
    await page.route("**/api/ask", (r) => r.fulfill({ json: { request_id: "r", status: "answered", parts: [{ text: "<img src=x onerror=window.__pwned=1> Labour is 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] }], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 } }));
    await openAsk(page);
    await page.getByTestId("question-input").fill("How long is the labour warranty?");
    await page.getByTestId("ask-button").click();
    await expect(page.getByTestId("answer")).toContainText("<img src=x");
    expect(await page.locator("[data-testid=answer] img").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  });
  test("the answer is announced to screen readers (aria-live)", async ({ page }) => {
    await openAsk(page);
    // The live region must exist before the answer arrives, or nothing is announced. It holds words only, never the answer itself (screens-round.spec.ts has what it says).
    const region = page.getByTestId("announce");
    await expect(region).toHaveAttribute("aria-live", "polite");
    await tapExample(page, "Answered with a source");
    await expect(region).toContainText("Answer complete");
  });
});
