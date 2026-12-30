import { expect, type Page } from "@playwright/test";
import company from "../config/company.json" with { type: "json" };
import { test, openAsk, openAskSettled, tapExample } from "./helpers.ts";

// The seven choices agreed on 2026-12-30, on the screens.
const BACK = "2026-12-31T00:00:00.000Z", NOW = "If this is happening now, get safe first, then call your local emergency number.";
const base = { request_id: "r", parts: [], model: "anthropic:claude-sonnet-5-6", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5, live_left: 4 };
const cites = (doc_id: number, quote: string) => ({ text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id, page: 1, quote, verified: true }] });
const reply = (page: Page, json: object, status = 200) => page.route("**/api/ask", (r) => r.fulfill({ status, json }));
const ask = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
const status = (page: Page, json: object) => page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: BACK, live_left: 5, checked_at: null, check_ok: null, ...json } }));
const madeUp = (page: Page, off: boolean) => off ? page.route((u) => u.pathname === "/", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(' data-made-up="true"', ' data-made-up="false"') }); }) : Promise.resolve();
const danger = { ...base, status: "handoff", reason: "danger", safety: company.safety.danger, handed_off: true, message: NOW };

test.describe("1. danger: one true sentence", () => {
  test("the demo says what to do, then once that nobody was told", async ({ page }) => {
    await openAsk(page); await ask(page, "I smell gas in my kitchen"); // the real server
    const card = page.getByTestId("handoff-card");
    await expect(card.getByRole("heading")).toHaveText(NOW);
    await expect(card.locator("p")).toHaveText("This is a demo, so nobody has been told. In a real company this would reach the support team at once, marked urgent.");
    await expect(page.getByTestId("answer")).not.toContainText(/I'll also pass|I've passed/);
  });
  for (const passed of [true, false]) test(`a client's own copy, ${passed ? "passed on" : "not passed on"}`, async ({ page }) => {
    await madeUp(page, true); await reply(page, { ...danger, handed_off: passed, ...(passed ? {} : { message: undefined }) });
    await openAsk(page); await ask(page, "I smell gas");
    const card = page.getByTestId("handoff-card");
    await expect(card.getByRole("heading")).toHaveText(NOW);
    await expect(card.locator("p")).toHaveText(passed ? "I've passed this to the support team, marked urgent." : "I could not pass this to the support team.");
  });
  for (const off of [false, true]) test(`a danger word in a request of another kind: the safety box stands, and nothing says "urgent", because the card is not (${off ? "a client's copy" : "the demo"})`, async ({ page }) => {
    await madeUp(page, off); await reply(page, { ...danger, reason: "refund", message: "A person decides on refunds, so I'll pass this to the support team." });
    await openAsk(page); await ask(page, "The plug is burnt. I want a refund.");
    await expect(page.getByTestId("safety")).toBeVisible();
    await expect(page.getByTestId("handoff-card").getByRole("heading")).toHaveText("A person decides on refunds, so I'll pass this to the support team.");
    await expect(page.getByTestId("answer")).not.toContainText(/urgent|If this is happening now/);
  });
});

test("2. the visitor's language stands under the company's line, marked as that language", async ({ page }) => {
  await openAsk(page); await ask(page, "Hilfe, Feuer in der Küche, der Trockner brennt");
  const box = page.getByTestId("safety"), also = box.getByTestId("safety-also");
  await expect(box.locator("p").first()).toHaveText(company.safety.danger.text);
  await expect(also).toHaveText("Wenn Sie in Gefahr sind, verlassen Sie das Gebäude und rufen Sie den Notruf.");
  await expect(also).toHaveAttribute("lang", "de");
  expect(await also.evaluate((el) => getComputedStyle(el).fontSize)).toBe("18px");
});

test.describe("3. the safety line beside the resting box", () => {
  const links = async (page: Page, id: string) => {
    const line = page.getByTestId(id);
    await expect(line).toHaveText(`${company.safety_short} Booking and visit policy, page\u00a03`);
    await line.getByRole("link").click();
    await expect(page).toHaveURL(/\/documents\/6\/3\?hl=/);
    await expect(page.getByTestId("page-text").locator("mark").first()).toBeAttached();
  };
  for (const [name, json] of [["the day's budget is gone", { state: "paused" }], ["the visitor's five are used", { live_left: 0 }]] as const) test(`shown while the box rests: ${name}`, async ({ page }) => {
    await status(page, json); await openAsk(page);
    await expect(page.getByTestId("rest-safety")).toBeInViewport({ ratio: 1 });
    await links(page, "rest-safety");
  });
  test("not shown while questions can be asked, and gone when the box wakes", async ({ page }) => {
    let left = 0;
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: BACK, live_left: left, checked_at: null, check_ok: null } }));
    await openAsk(page); await expect(page.getByTestId("rest-safety")).toBeVisible();
    left = 5; await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByTestId("rest-safety")).toBeHidden();
  });
  test("under an answer too, and the line is on the screen once, not twice", async ({ page }) => {
    await status(page, { live_left: 0 }); await openAsk(page); await tapExample(page, "Not found in the documents");
    await expect(page.getByTestId("rest-safety")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("foot-safety")).toBeHidden();
  });
  test("not beside the full safety box: the danger question that used up the last one", async ({ page }) => {
    await reply(page, { ...danger, live_left: 0 }); await openAskSettled(page); await status(page, { live_left: 0 }); await ask(page, "I smell gas");
    await expect(page.getByTestId("safety")).toBeVisible(); await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.getByTestId("rest-safety")).toBeHidden(); await expect(page.getByTestId("foot-safety")).toHaveCount(0);
    await tapExample(page, "Answered with a source"); await expect(page.getByTestId("rest-safety")).toBeVisible(); // the box has gone with its question
  });
  test("laptop: beside the pinned box, its two lines stand under each other and leave the box its width", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await status(page, { live_left: 0 });
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 800 }); await openAsk(page); await tapExample(page, "Answered with a source");
      const [box, note, line] = [await page.locator("#q").boundingBox(), await page.locator("#live-left").boundingBox(), await page.getByTestId("rest-safety").boundingBox()];
      expect(box!.width, `${width}`).toBeGreaterThanOrEqual(290);
      expect(Math.abs(note!.x - line!.x)).toBeLessThanOrEqual(1); expect(line!.y).toBeGreaterThanOrEqual(note!.y + note!.height);
      expect((await page.locator("#composer").boundingBox())!.height).toBeLessThanOrEqual(130);
    }
    await page.getByTestId("source-link").first().click(); await expect(page.getByTestId("page-view")).toBeVisible(); // the column is narrow now: the lines go under the box
    expect((await page.locator("#q").boundingBox())!.width).toBeGreaterThanOrEqual(290);
  });
});

// Row 56 of the last check (2026-12-30): the page's first status reply, late, put back the old number of questions left, and the box woke up.
test.describe("a status reply that is older than the last answer", () => {
  const checked = { back_at: BACK, checked_at: new Date().toISOString(), check_ok: true };
  for (const [name, code, answer, later] of [
    ["the last question of the five", 200, { ...base, status: "not_in_documents", live_left: 0 }, { state: "ok", live_left: 0 }],
    ["the day's questions used up", 429, { back_at: BACK, paused: true, message: "Used up." }, { state: "paused", live_left: 0 }],
  ] as const) test(`${name}: the box stays at rest`, async ({ page }) => {
    let answered = false, release = () => {}; const held = new Promise<void>((r) => { release = r; });
    await page.route("**/api/status", async (r) => { const old = !answered; if (old) await held; await r.fulfill({ json: { ...checked, ...(old ? { state: "ok", live_left: 5 } : later) } }); });
    await page.route("**/api/ask", async (r) => { answered = true; await r.fulfill({ status: code, json: answer }); });
    await page.goto("/", { waitUntil: "commit" }); // the load event would wait for the replies that are held back
    await expect(page.getByTestId("example").first()).toBeVisible();
    await ask(page, "Do you repair boats?");
    await expect(page.getByTestId("question-input")).toBeDisabled();
    release();
    await expect(page.getByTestId("status-line")).toContainText(code === 200 ? "working" : "Paused"); // the newest status is on the page
    await page.waitForTimeout(300); // and the old one had its time to do harm
    await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.locator("#live-left")).not.toContainText("5 live questions");
  });
});

test.describe("4. 'For 2025 repairs'", () => {
  test("on the source, in the list and on the page itself; nothing red", async ({ page }) => {
    await reply(page, { ...base, status: "answered", parts: [cites(3, "Labour (our work)")] });
    await openAsk(page); await ask(page, "My repair was in March 2025, is labour covered?");
    const tags = [page.locator(".slip .tag")];
    await expect(tags[0]!).toHaveText("For 2025 repairs");
    const calm = async () => { for (const t of await page.locator(".tag", { hasText: "For 2025 repairs" }).all()) expect(await t.evaluate((el) => { const c = document.createElement("i"); c.style.color = "var(--c-brick)"; document.body.append(c); const brick = getComputedStyle(c).color; c.remove(); return getComputedStyle(el).backgroundColor === brick; })).toBe(false); };
    await calm();
    await page.goto("/documents");
    const row = page.getByTestId("doc-row").filter({ hasText: "version 2 (2025)" });
    await expect(row.locator(".tag")).toHaveText("For 2025 repairs"); await expect(row).toContainText("Newer: version 3 (2026)"); await calm();
    await page.goto("/documents/3/1");
    await expect(page.locator(".pv-head .tag")).toHaveText("For 2025 repairs"); await calm();
  });
  test("'Replaced', in brick, stays for a document that no longer applies to anyone", async ({ page }) => {
    await page.route("**/docs/manifest.json", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: ((await res.json()) as { tag?: string }[]).map(({ tag: _, ...d }) => d) }); });
    await page.goto("/documents");
    const tag = page.locator(".doc-row .tag").first();
    await expect(tag).toHaveText("Replaced");
    expect(await tag.evaluate((el) => { const c = document.createElement("i"); c.style.color = "var(--c-brick)"; document.body.append(c); const brick = getComputedStyle(c).color; c.remove(); return getComputedStyle(el).backgroundColor === brick; })).toBe(true);
  });
});

test.describe("5. the test report", () => {
  test("which version, how many runs, the first score", async ({ page }) => {
    await page.goto("/report");
    const about = page.getByTestId("about-runs").getByRole("listitem");
    await expect(about.nth(0)).toHaveText("The same 40 questions have been run ten times while the app was improved, and two faults they found were fixed, so they are no longer a fully independent test. The first run scored 72%.");
    await expect(about.nth(1), "a full score is not a promise").toHaveText("A full score does not mean it never slips. On 74 other questions it gave no wrong answer, but it passed four on to a person, and once said it found nothing, when the documents had the answer.");
  });
  test("cost is counted one way: for 1,000 questions", async ({ page }) => {
    await page.goto("/report");
    const row = page.getByTestId("mark-row").filter({ hasText: "cost of 1,000 questions, the answer alone" });
    await expect(row).toContainText("US$24"); await expect(row).toContainText("US$0.55 or less");
    await expect(page.locator("main")).not.toContainText(/US\$0\.000|\d Neurons\)/);
  });
  test("the version the app runs is scored, so no line about an older one; an older run points to it", async ({ page }) => {
    await page.goto("/report");
    const about = page.getByTestId("about-runs");
    await expect(about).toContainText("no longer a fully independent test");
    await expect(about).not.toContainText(/not scored yet|It has changed since/);
    const now = new URL((await page.getByTestId("download-json").getAttribute("href"))!, page.url()).pathname.replace("/results/", "").replace(".json", "");
    await page.locator("ul.doc-list").getByRole("link").filter({ hasText: "Claude Sonnet 5.5" }).first().click();
    await expect(about.getByRole("listitem").first()).toHaveText("These scores are for the app as it was on 17 December 2026. It has changed since. See the scores of the version that answers now.");
    await about.getByRole("link", { name: "See the scores of the version that answers now" }).click();
    await expect(page).toHaveURL(new RegExp(`/report/${now}$`));
  });
  test("the run before the last fix, on the same instructions, points to the newest run too, and does not carry its note", async ({ page }) => {
    await page.goto("/report");
    await page.locator("ul.doc-list").getByRole("link").filter({ hasText: "Claude Sonnet 5.6" }).nth(1).click();
    const about = page.getByTestId("about-runs");
    await expect(about.getByRole("listitem").first()).toHaveText("These scores are for the app as it was on 30 December 2026. It has changed since. See the scores of the version that answers now.");
    await expect(about).not.toContainText("never slips");
  });
  test("a run without a miss says so when only the failed ones are asked for", async ({ page }) => {
    await page.goto("/report");
    await page.getByTestId("failed-only").check();
    await expect(page.getByTestId("result-row")).toHaveCount(0);
    await expect(page.getByTestId("none-failed")).toHaveText("No question failed in this run.");
    await page.getByTestId("failed-only").uncheck();
    await expect(page.getByTestId("result-row")).toHaveCount(40);
  });
  test("a version that is not scored yet says so", async ({ page }) => {
    await page.route("**/results/index.json", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: ((await res.json()) as { model: string }[]).filter((x) => x.model !== "claude-code:claude-sonnet-5-6") }); });
    await page.goto("/report");
    await expect(page.getByTestId("about-runs")).toContainText("It has changed since. The demo now answers with Claude Sonnet 5.6, and that version is not scored yet.");
  });
});

test("6. How it works claims only what is proved", async ({ page }) => {
  await page.goto("/how-it-works");
  const main = page.locator("main");
  for (const s of ["When your question mentions danger, the company's own safety line stands above the answer.",
    "That one missed the quality mark, 84% correct with the right page where 90% was needed",
    "A claim that fails is written again once, or left out. This proves that the words are on the page and the figures match. Whether that rule is the right one for you is still the model's judgment, so open the page."]) await expect(main).toContainText(s);
  await expect(main).not.toContainText(/before anything else|is dropped/);
});

test.describe("7. a safety line whenever there is no answer", () => {
  const nothing: [string, object, number?][] = [
    ["not found", { ...base, status: "not_in_documents" }], ["held back", { ...base, status: "unchecked" }],
    ["a person", { ...base, status: "handoff", reason: "asked", message: "I'll pass this to the support team." }],
    ["an error", { error: "x", message: "Something went wrong on our side. Try again, or try an example." }, 502], ["a rush", { error: "x", message: "Many people are asking right now. Try again in a minute." }, 429],
  ];
  for (const [name, json, code] of nothing) test(`under ${name}`, async ({ page }) => {
    await reply(page, json, code); await openAsk(page); await ask(page, "I can feel a buzz when I touch the metal on the washing machine");
    const line = page.getByTestId("foot-safety");
    await expect(line).toHaveCount(1); await expect(line).toBeVisible();
    await expect(line).toHaveText(`${company.safety_short} Booking and visit policy, page\u00a03`);
    await expect(line.getByRole("link")).toHaveAttribute("href", /^\/documents\/6\/3\?hl=/);
  });
  test("under a saved example without an answer, and when the visitor is offline", async ({ page, context }) => {
    await openAsk(page); await tapExample(page, "Not found in the documents");
    await expect(page.getByTestId("foot-safety")).toBeVisible();
    await context.setOffline(true); await ask(page, "What is the call-out fee?");
    await expect(page.getByTestId("offline-message").getByTestId("foot-safety")).toBeVisible();
    await context.setOffline(false);
  });
  test("under the note after a reload that lost the answer", async ({ page }) => {
    await page.route("**/api/ask", () => {}); await openAsk(page); await ask(page, "I can feel a buzz when I touch the washer");
    await expect(page.getByTestId("step-text")).toBeVisible(); await page.reload();
    await expect(page.getByTestId("reload-note").getByTestId("foot-safety")).toBeVisible();
  });
  test("not under an answer, and not under the full safety box", async ({ page }) => {
    await reply(page, { ...base, status: "answered", parts: [cites(2, "Labour (our work) 12 months")] }); await openAsk(page); await ask(page, "How long is labour covered?");
    await expect(page.getByTestId("answer")).toContainText("Labour is covered"); await expect(page.getByTestId("foot-safety")).toHaveCount(0);
    await reply(page, danger); await ask(page, "I smell gas");
    await expect(page.getByTestId("safety")).toBeVisible(); await expect(page.getByTestId("foot-safety")).toHaveCount(0);
  });
  test("a company that wrote no short line shows none", async ({ page }) => {
    await page.route((u) => u.pathname === "/", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(/ data-safety[a-z-]*="[^"]*"/g, "") }); });
    await reply(page, { ...base, status: "not_in_documents" }); await openAsk(page); await ask(page, "Boats?");
    await expect(page.getByTestId("not-in-docs")).toBeVisible(); await expect(page.getByTestId("foot-safety")).toHaveCount(0);
  });
});
