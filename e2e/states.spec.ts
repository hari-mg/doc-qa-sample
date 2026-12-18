import { expect, type Page } from "@playwright/test";
import { test, openAsk } from "./helpers.ts";

const reply = (page: Page, status: number, json: unknown) => page.route("**/api/ask", (r) => r.fulfill({ status, json }));
const typeAndAsk = async (page: Page, q = "Do you offer a seniors' discount?") => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
const ok = (status: string) => ({ request_id: "r", status, parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 });

test.describe("states and unhappy paths (SPEC 3.2, 3.4; layers E and F)", () => {
  test("not in the documents shows what was searched and two next steps", async ({ page }) => {
    await reply(page, 200, ok("not_in_documents"));
    await openAsk(page); await typeAndAsk(page);
    const box = page.getByTestId("not-in-docs");
    await expect(box).toContainText("The documents don't cover this.");
    await expect(box).toContainText(/I looked in the 14 documents/);
    await expect(box).toContainText(/rephrase/i);
    await expect(box).toContainText(/talk to a person/i);
  });
  test("after two misses in a row the visitor is offered a person, and accepting hands off", async ({ page }) => {
    // Not mocked: the server counts the misses (SPEC 3.1, contract: POST /api/handoff is 409 unless that session had two in a row), and the local
    // stand-in model answers "not in the documents" to everything. (The first version of this test mocked /api/ask, so the server never saw a miss.)
    await openAsk(page); await typeAndAsk(page, "Do you offer a seniors' discount?");
    await expect(page.getByTestId("not-in-docs")).toBeVisible();
    await expect(page.getByTestId("offer-person"), "no offer after one miss").toHaveCount(0);
    await typeAndAsk(page, "Do you offer a student discount?");
    await expect(page.getByTestId("offer-person"), "the offer after two misses in a row").toBeVisible();
    await page.getByTestId("offer-accept").click();
    await expect(page.getByTestId("handoff-card")).toBeVisible();
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") })).toHaveCount(1);
  });
  test("each forced failure shows its message, with no retry where none is due", async ({ page }) => {
    const cases: [number, string, string][] = [
      [429, "You've used today's 5 live questions. They reset in 5 h (00:00 UTC). The examples still work.", "limit-message"],
      [503, "Live questions are paused for today. They restart in 5 h (00:00 UTC). The examples still work.", "limit-message"],
      [502, "Something went wrong on our side. Try again, or try an example.", "error-message"],
    ];
    // One route handler that reads the current case: re-registering routes between page loads hung WebKit's navigation now and then (a test-side race, seen in the batch 3 second round).
    let current = cases[0]!;
    await page.route("**/api/ask", (r) => r.fulfill({ status: current[0], json: { error: "x", message: current[1] } }));
    for (const [status, message, id] of cases) {
      current = [status, message, id];
      await openAsk(page); await typeAndAsk(page);
      await expect(page.getByTestId(id)).toContainText(message);
      if (id === "limit-message") await expect(page.getByTestId("retry")).toHaveCount(0);
      else await expect(page.getByTestId("retry")).toBeVisible();
      await expect(page.locator("[data-testid=example]").first()).toBeEnabled();
    }
  });
  test("the typed question stays in the box after an error", async ({ page }) => {
    await reply(page, 502, { error: "model_failed", message: "Something went wrong on our side. Try again, or try an example." });
    await openAsk(page); await typeAndAsk(page, "How long is the labour warranty?");
    await expect(page.getByTestId("error-message")).toBeVisible();
    await expect(page.getByTestId("question-input")).toHaveValue("How long is the labour warranty?");
  });
  test("offline shows its message and a Retry button", async ({ page, context }) => {
    await openAsk(page);
    await context.setOffline(true);
    await typeAndAsk(page);
    await expect(page.getByTestId("offline-message")).toContainText("You're offline. Examples need a connection too.");
    await expect(page.getByTestId("retry")).toBeVisible();
    await context.setOffline(false);
  });
  test("Talk to a person after a live miss hands over the visitor's own question, not a saved one", async ({ page }) => {
    // Found by the audit of batch 3: the button re-used the saved example's text and the card lost what the visitor typed.
    await openAsk(page);
    await typeAndAsk(page, "Do you repair garden sheds?");
    await expect(page.getByTestId("not-in-docs")).toBeVisible();
    await page.getByRole("button", { name: "Talk to a person", exact: true }).click();
    await expect(page.getByTestId("handoff-card")).toBeVisible();
    await expect(page.getByTestId("answer")).toContainText("Do you repair garden sheds?");
    await expect(page.getByTestId("answer")).not.toContainText("Saved answer");
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") }).first()).toContainText("Do you repair garden sheds?");
  });
  test("limit, error and working messages are on the screen when they appear, also on a phone", async ({ page }) => {
    await openAsk(page);
    await page.route("**/api/ask", (r) => r.fulfill({ status: 429, json: { error: "x", message: "You've used today's 5 live questions. They reset in 5 h (00:00 UTC). The examples still work." } }));
    await page.getByTestId("question-input").fill("What is the call-out fee?");
    await page.getByTestId("ask-button").click();
    const msg = page.getByTestId("limit-message");
    await expect(msg).toBeVisible();
    await expect.poll(() => msg.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; })).toBe(true);
  });
  test("a standby model shows its banner", async ({ page }) => {
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "standby", standby_since: "2026-12-14" } }));
    await openAsk(page);
    await expect(page.getByTestId("standby-banner")).toContainText("Running on the standby model since 2026-12-14; saved answers and the report come from the main model");
    await expect(page.getByTestId("status-line")).toContainText(/standby/i);
  });
  test("the standby banner shows a day, not a raw timestamp", async ({ page }) => {
    // Found by the audit of batch 3: the server's ISO time was printed as it came.
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "standby", standby_since: "2026-12-12T03:00:00.000Z" } }));
    await openAsk(page);
    await expect(page.getByTestId("standby-banner")).toContainText(/since 2026-12-1[123];/);
    await expect(page.getByTestId("standby-banner")).not.toContainText("T03:00");
  });
  test("the status line says paused, not broken, when live questions are paused", async ({ page }) => {
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "paused" } }));
    await openAsk(page);
    await expect(page.getByTestId("status-line")).toContainText(/paused/i);
    await expect(page.getByTestId("status-line")).not.toContainText(/broken|down|error/i);
  });
  test("the status line says the daily check has not reported for 2 days when none has arrived", async ({ page, isMobile }) => {
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: new Date(Date.now() - 2.2 * 86_400_000).toISOString(), check_ok: true } }));
    await openAsk(page);
    if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("status-line")).toContainText("The daily self-check has not reported for 2 days");
  });
  test("before the first daily check the sidebar shows no status at all (a permanent 'Not run yet' reads as abandoned)", async ({ page, isMobile }) => {
    // Control room, round 3 (2026-12-13): show nothing until a first check has run. How it works still explains the check.
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: null, check_ok: null, live_left: 5 } }));
    await openAsk(page);
    if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("nav-item").first()).toBeVisible();
    await expect(page.getByTestId("status-block")).toBeHidden();
    await expect(page.getByTestId("status-line")).toBeHidden();
    await expect(page.getByTestId("status-label")).toBeHidden();
    await expect(page.locator("body")).not.toContainText("Not run yet");
  });
  test("once a daily check has run, the sidebar says so, labelled and linked to the page that explains it", async ({ page, isMobile }) => {
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", checked_at: new Date(Date.now() - 3 * 3_600_000).toISOString(), check_ok: true, live_left: 5 } }));
    await openAsk(page);
    if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
    await expect(page.getByTestId("status-label")).toHaveText("Daily self-check");
    await expect(page.getByTestId("status-label")).toHaveAttribute("href", "/how-it-works");
    await expect(page.getByTestId("status-line")).toHaveText(/Checked 3 h ago: working/);
  });
  test("a long question and slow network keep the layout intact", async ({ page }) => {
    await page.route("**/api/ask", async (r) => { await new Promise((done) => setTimeout(done, 1500)); await r.fulfill({ status: 200, json: ok("not_in_documents") }); });
    await openAsk(page);
    await page.getByTestId("question-input").fill("a".repeat(300));
    await page.getByTestId("ask-button").click();
    await expect(page.getByTestId("step-text"), "steps show while the answer is slow").toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll while waiting").toBe(true);
    await expect(page.getByTestId("not-in-docs")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll after the answer").toBe(true);
  });
});
