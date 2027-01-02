import { chromium, devices, expect, type Page } from "@playwright/test";
import { test, openAsk, openAskSettled, tapExample, openExamples, openQuestions, SCREENS, openPair } from "./helpers.ts";

// The page side of the review of 2026-12-30. Each number is a finding's.
const QUOTE = "Labour (our work) 12 months";
const answered = { request_id: "r-1", status: "answered", parts: [{ text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: QUOTE, verified: true }] }], model: "anthropic:claude-sonnet-5-6", live_left: 4, dropped: 0 };
const reply = (page: Page, body: object, wait = 0) => page.route("**/api/ask", async (r) => { if (wait) await new Promise((x) => setTimeout(x, wait)); await r.fulfill({ json: body }).catch(() => {}); });
const typeAndEnter = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };

test.describe("25: the first view, before app.js has run", () => {
  for (const [w, height] of [[1440, 790], [1024, 768], [390, 844]] as const) {
    test(`at ${w} px the heading, the question box and the screens show; the theme switch waits`, async ({ page }) => {
      await page.setViewportSize({ width: w, height });
      await page.route("**/app.js", () => {}); // never arrives
      await page.goto("/", { waitUntil: "commit" });
      await expect(page.getByRole("heading", { name: "Ask about a repair" })).toBeVisible();
      await expect(page.getByLabel("Your question")).toBeVisible();
      await expect(page.getByTestId("theme-switch")).toBeHidden();
      await expect(page.getByText("Loading…")).toBeHidden();
      if (w >= 960) await expect(page.getByTestId("nav-item").first()).toBeVisible();
    });
  }
  test("another screen says Loading, never the Ask heading", async ({ page }) => {
    await page.route("**/app.js", () => {});
    await page.goto("/report", { waitUntil: "commit" });
    await expect(page.getByText("Loading…")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ask about a repair" })).toBeHidden();
  });
  test("a question typed and sent before app.js has loaded is asked once it has", async ({ page }) => {
    let let_go!: () => void; const held = new Promise<void>((r) => (let_go = r));
    await page.route("**/app.js", async (r) => { await held; await r.continue(); });
    await reply(page, answered);
    await page.goto("/", { waitUntil: "commit" });
    await page.getByLabel("Your question").fill("How long is the labour warranty?");
    await page.getByRole("button", { name: "Ask" }).click();
    let_go();
    await expect(page.getByTestId("answer")).toContainText("How long is the labour warranty?");
  });
  test("with scripts off, the message is the first thing on the page and nothing dead shows", async ({ browser, baseURL }) => {
    const page = await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 790 } })).newPage();
    await page.goto(`${baseURL}/`);
    const box = (await page.locator(".no-script").boundingBox())!;
    expect(box.y).toBeLessThan(400);
    await expect(page.getByTestId("theme-switch")).toBeHidden();
    await expect(page.locator("textarea")).toBeHidden();
    await page.context().close();
  });
});

test.describe("11: the answer survives a reload, and an example has an address", () => {
  test("a typed answer is still there after a reload, and its question is not in the address", async ({ page }) => {
    await reply(page, answered);
    await openAsk(page);
    await typeAndEnter(page, "How long is the labour warranty?");
    await expect(page.getByTestId("answer")).toContainText("12 months");
    await page.reload();
    await expect(page.getByTestId("answer")).toContainText("Labour is covered for 12 months.");
    expect(new URL(page.url()).search).toBe("");
  });
  test("Back from another site shows it again too, and opening the plain address starts afresh", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    await page.goto("about:blank"); await page.goBack();
    await expect(page.getByTestId("answer")).toBeVisible();
    await page.goto("/");
    await expect(page.getByTestId("example").first()).toBeVisible();
    await expect(page.getByTestId("answer")).toHaveCount(0);
  });
  test("a reload while waiting puts the question back in the box and says so", async ({ page }) => {
    await reply(page, answered, 8_000);
    await openAsk(page);
    await typeAndEnter(page, "How long is the labour warranty?");
    await expect(page.getByTestId("step-text")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("reload-note")).toContainText("Your question is back in the box");
    await expect(page.getByTestId("question-input")).toHaveValue("How long is the labour warranty?");
    // Kept through a second reload too (found by the review of the fixes).
    await page.reload();
    await expect(page.getByTestId("reload-note")).toBeVisible();
    await expect(page.getByTestId("question-input")).toHaveValue("How long is the labour warranty?");
  });
  test("a question lost to a dropped connection is also back in the box after a reload, in words that are true", async ({ page }) => {
    await openAsk(page);
    await page.route("**/api/ask", (r) => r.abort());
    await typeAndEnter(page, "How long is the labour warranty?");
    await expect(page.getByTestId("offline-message")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("reload-note").locator("p").first()).toHaveText("The answer did not arrive. Your question is back in the box.");
    await expect(page.getByTestId("question-input")).toHaveValue("How long is the labour warranty?");
  });
  test("an example's address opens that example for someone else, and Back still works", async ({ page, browser, baseURL }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const url = page.url();
    expect(url).toMatch(/\/\?example=ex-/);
    const asked = await page.locator(".asked q").textContent();
    const other = await (await browser.newContext()).newPage();
    await other.goto(url.replace(new URL(url).origin, baseURL!));
    await expect(other.locator(".asked q")).toHaveText(asked!);
    await other.getByTestId("source-link").first().click();
    await expect(other).toHaveURL(/\/documents\//);
    await other.goBack();
    await expect(other).toHaveURL(url.replace(new URL(url).origin, baseURL!));
    await other.context().close();
  });
  test("a hand-off example opened by its address adds one card to the inbox, however often it is reloaded; an unknown address is just the Ask screen", async ({ page }) => {
    await page.goto("/?example=ex-talk-person");
    await expect(page.getByTestId("handoff-card")).toBeVisible();
    await page.reload(); await page.goto("/?example=ex-talk-person");
    await expect(page.getByTestId("handoff-card")).toBeVisible();
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") })).toHaveCount(1);
    await page.goto("/?example=nope");
    await expect(page.getByTestId("question-input")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});

test("12: after typing and pressing Enter the focus is on the answer, with no frame round it; a button still shows its ring", async ({ page, isMobile }) => {
  await reply(page, answered);
  await openAskSettled(page);
  await page.getByTestId("question-input").fill("How long is the labour warranty?");
  if (isMobile) await page.getByTestId("ask-button").press("Enter"); else await page.keyboard.press("Enter");
  const answer = page.getByTestId("answer");
  await expect(answer).toBeFocused();
  expect(await answer.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  await page.getByTestId("cite-mark").first().focus();
  await page.keyboard.press("Shift");
  expect(await page.getByTestId("cite-mark").first().evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
});

test("13: 'Talk to a person' under an example's answer shows the staff the answer too", async ({ page }) => {
  await openAsk(page);
  await tapExample(page, "Answered with a source");
  await expect(page.locator(".source .qline").first()).toBeVisible(); // the quotes are drawn again when the page texts arrive, and on a phone that moves the button (a known limit, 31 Dec: a tap at that very moment is lost)
  await page.getByTestId("handoff-aside").getByRole("button", { name: "Talk to a person" }).click();
  await page.getByTestId("handoff-card").getByRole("link").click();
  const card = page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") });
  await expect(card.getByTestId("card-assistant").first()).toContainText("12 months on labour");
  await expect(card.getByTestId("card-pages")).toContainText(/warranty policy/i);
});

test("26: a typed answer names the model that wrote it", async ({ page }) => {
  await reply(page, answered);
  await openAsk(page);
  await typeAndEnter(page, "How long is the labour warranty?");
  await expect(page.getByTestId("live-note")).toHaveText("Answered live by Claude Sonnet 5.6.");
});

test("23: an answer that failed its check never says the documents lack it", async ({ page }) => {
  await reply(page, { ...answered, status: "unchecked", parts: [], message: "I found pages about this, but I couldn't check my answer against them.", nearest: [{ doc_id: 2, page: 1 }] });
  await openAsk(page);
  await typeAndEnter(page, "How long is the labour warranty?");
  await expect(page.getByTestId("answer")).toContainText("I couldn't check my answer");
  await expect(page.getByTestId("answer")).not.toContainText(/not found|not in the documents|couldn't find/i);
});

test("21: with the protections on, no screen, page picture or PDF is blocked", async ({ page, request, baseURL }) => {
  const blocked: string[] = [];
  page.on("console", (m) => { if (/content security policy|refused to/i.test(m.text())) blocked.push(m.text()); });
  for (const s of SCREENS) { await page.goto(s.path); await expect(page.locator("main h1").first()).toBeVisible(); }
  await page.goto(`/documents/2/1?hl=${encodeURIComponent(QUOTE)}`);
  await expect(page.getByTestId("page-hit").first()).toBeVisible();
  expect(blocked).toEqual([]);
  for (const path of ["/", "/app.js", "/app.css", "/docs/manifest.json", "/results/index.json", "/share.png"]) {
    const h = (await request.get(`${baseURL}${path}`)).headers();
    expect(h["content-security-policy"], path).toContain("default-src 'self'");
    expect(h["x-content-type-options"], path).toBe("nosniff");
  }
  expect((await request.get(`${baseURL}/`)).headers()["cache-control"]).toContain("no-transform");
  const pdf = (await request.get(`${baseURL}/docs/customer-faq.pdf`)).headers();
  expect(pdf["content-security-policy"], "a policy would stop the browser's own PDF viewer").toBeUndefined();
});

test("15: the staff papers say how a client would keep them apart", async ({ page }) => {
  for (const path of ["/documents", "/how-it-works"]) { await page.goto(path); await expect(page.locator("main")).toContainText("customers and staff get separate assistants"); }
});

test("16, 17, 18 and 27: the report says what was measured, shows both models, the cost and the corrections", async ({ page }) => {
  await openPair(page);
  await expect(page.locator("main")).not.toContainText("rises with a better model");
  const about = page.getByTestId("about-runs");
  await page.getByText("How to read these scores").click(); await openQuestions(page);
  await expect(about).toContainText("Claude Opus 5.5 scored 84%: all but one of its misses were right answers that cited one page too many");
  await expect(about).toContainText(/1,000 questions cost about US\$\d+ on Claude/);
  await expect(about).toContainText("Six of the 40 questions were corrected after the first run");
  await expect(about.getByRole("link", { name: "Every change is in the public log" })).toHaveAttribute("href", /doc-qa-sample\/blob\/main\/docs\/what-broke\.md$/);
  await expect(page.getByTestId("other-result")).toHaveCount(40);
  await expect(page.getByTestId("other-result").filter({ hasText: "failed" })).toHaveCount(4);
  await page.getByTestId("whose-answers").getByRole("link").click();
  await expect(page.locator(".toolbar h2")).toHaveText("Every question, answered by Gemma 4 26B");
  await expect(page.getByTestId("whose-answers")).toContainText("For the paid model");
});

test("28: the made-up inbox cards show questions the documents really do not answer", async ({ page }) => {
  await page.goto("/inbox");
  await expect(page.locator("main")).not.toContainText(/gas (boiler|cooker)/i);
  await openAsk(page); await openExamples(page);
});

test("9: Android's largest text setting makes the whole page larger, and nothing leaves the screen", async ({ baseURL }, info) => {
  test.skip(info.project.name !== "chromium-phone", "Chrome on Android only; the switch below imitates its setting");
  const size = async (args: string[]) => {
    const b = await chromium.launch({ args });
    const p = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
    const out: { help: number; button: number; over: number }[] = [];
    for (const path of ["/", "/report", "/documents/2/1"]) {
      await p.goto(`${baseURL}${path}`); await expect(p.locator("main h1, main h2").first()).toBeVisible(); await p.waitForTimeout(400);
      out.push(await p.evaluate(() => ({ help: parseFloat(getComputedStyle(document.querySelector("main p")!).fontSize), button: parseFloat(getComputedStyle(document.querySelector("main button, main a")!).fontSize), over: document.documentElement.scrollWidth - innerWidth })));
    }
    await b.close();
    return out;
  };
  const normal = await size([]), large = await size(["--blink-settings=accessibilityFontScaleFactor=2"]);
  normal.forEach((n, i) => {
    expect(large[i]!.help, `text on screen ${i}`).toBeGreaterThan(n.help * 1.7);
    expect(large[i]!.button, `buttons on screen ${i}`).toBeGreaterThan(n.button * 1.7);
    expect(large[i]!.over, `screen ${i} is wider than the phone`).toBeLessThanOrEqual(1);
  });
});
