// The last round of fixes, agreed 2 January 2027: one test for each fault of the page, seen failing first.
import { expect, type Page } from "@playwright/test";
import { openAsk, openAskSettled, openSidebar, POINTS, streamAnswers, test, wholeAnswer } from "./helpers.ts";

const type = async (page: Page, text: string) => { await page.getByTestId("question-input").fill(text); await page.getByTestId("ask-button").click({ force: true }); };
const top = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
const FEE = "What does an evening visit cost?";

test("a greeting gets its fixed line: no badge, no pages, no offer of a person, and no question is used", async ({ page }) => {
  await openAskSettled(page);
  const left = await page.getByTestId("live-left").textContent();
  await type(page, "hi");
  await expect(page.getByTestId("answer")).toContainText("Hello! Ask about a repair, a price or an error code.");
  await expect(page.getByTestId("answer-status")).toHaveCount(0);
  await expect(page.getByTestId("nearest")).toHaveCount(0);
  await expect(page.getByTestId("answer").getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("live-left")).toHaveText(left!);
  await expect(page.getByTestId("announce")).toContainText("Hello!");
});

test("a danger typed while an answer is loading shows its line at once, and the running answer is not lost", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] });
  await expect(page.locator(".point")).toHaveCount(1);
  await type(page, "I smell gas");
  await expect(page.getByTestId("safety")).toBeInViewport();
  await expect(page.getByTestId("safety")).toContainText("leave the building");
  await expect(page.locator(".point")).toHaveCount(1);
  await s.send({ event: "point", part: POINTS[1] }, wholeAnswer(POINTS.slice(0, 2)));
  await expect(page.getByTestId("answer-status")).toHaveText("Answered, with sources");
  await expect(page.locator(".point")).toHaveCount(2);
  await expect(page.getByTestId("safety")).toHaveCount(1);
  await expect(page.getByTestId("question-input"), "what was typed is still there to send").toHaveValue("I smell gas");
  await expect(page.locator(".asked")).toContainText(FEE);
});
test.describe("a danger typed while an answer is loading, and the check for danger gives no reply", () => {
  const SHORT = "Smell gas, or in danger? Leave the building first";
  for (const how of ["fails", "is cut off", "never ends"] as const) test(`the short safety line shows when it ${how}, and the running answer is not lost`, async ({ page }) => {
    await openAsk(page);
    const s = await streamAnswers(page);
    await type(page, FEE);
    await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] });
    await expect(page.locator(".point")).toHaveCount(1);
    await page.route("**/api/safety", (r) => (how === "fails" ? r.fulfill({ status: 500, json: { message: "x" } }) : how === "is cut off" ? r.abort() : undefined));
    await type(page, "i smell gas");
    const line = page.getByTestId("unchecked-safety");
    await expect(line).toContainText(SHORT, { timeout: 8000 }); await expect(line).toBeInViewport(); // three seconds at most when there is no reply
    await expect(page.locator(".point")).toHaveCount(1);
    await s.send({ event: "point", part: POINTS[1] }, wholeAnswer(POINTS.slice(0, 2)));
    await expect(page.getByTestId("answer-status")).toHaveText("Answered, with sources");
    await expect(page.locator(".point")).toHaveCount(2);
    await expect(line, "it stays with the answer").toBeVisible();
    await expect(page.getByTestId("question-input")).toHaveValue("i smell gas");
    await page.unroute("**/api/safety");
    await page.getByTestId("ask-button").click();
    await expect(line, "the next question starts afresh").toBeHidden();
  });
  test("it stands on the screen once: not beside the same words under an error, and not beside the full line", async ({ page }) => {
    await openAsk(page);
    const s = await streamAnswers(page);
    await type(page, FEE); await expect(page.getByTestId("step-text")).toBeVisible();
    await page.route("**/api/safety", (r) => r.fulfill({ status: 500, json: { message: "x" } }));
    await type(page, "i smell gas"); await expect(page.getByTestId("unchecked-safety")).toBeVisible();
    await s.send({ event: "end", http: 500, body: { message: "Something went wrong on our side. Try again, or try an example." } });
    await expect(page.getByTestId("error-message")).toBeVisible();
    await expect(page.getByText(SHORT).filter({ visible: true })).toHaveCount(1);
  });
  test("a check that replies says what it knows: no line for a harmless text, the full line when a second try gets through", async ({ page }) => {
    await openAsk(page);
    await streamAnswers(page);
    await type(page, FEE); await expect(page.getByTestId("step-text")).toBeVisible();
    await type(page, "and for parts?"); await page.waitForTimeout(400);
    await expect(page.getByTestId("unchecked-safety")).toBeHidden();
    await page.route("**/api/safety", (r) => r.abort());
    await type(page, "i smell gas"); await expect(page.getByTestId("unchecked-safety")).toBeVisible();
    await page.unroute("**/api/safety");
    await type(page, "i smell gas");
    await expect(page.getByTestId("safety")).toContainText("leave the building"); await expect(page.getByTestId("unchecked-safety")).toBeHidden();
  });
  test("a later harmless text does not take the line away from a danger that nobody could check", async ({ page }) => {
    await openAsk(page);
    await streamAnswers(page);
    await type(page, FEE); await expect(page.getByTestId("step-text")).toBeVisible();
    await page.route("**/api/safety", (r) => r.abort());
    await type(page, "i smell gas"); await expect(page.getByTestId("unchecked-safety")).toBeVisible();
    await page.unroute("**/api/safety");
    const checked = page.waitForResponse("**/api/safety");
    await type(page, "and for parts?"); await checked; await page.waitForTimeout(300);
    await expect(page.getByTestId("unchecked-safety")).toBeVisible();
  });
  test("a text that is too long has the short line too when its check fails, for as long as it is too long", async ({ page }) => {
    await openAsk(page);
    await page.route("**/api/safety", (r) => r.abort());
    await page.getByTestId("question-input").fill("i smell gas in the kitchen and the dryer was on ".repeat(8));
    await page.waitForTimeout(600); await expect(page.getByTestId("unchecked-safety")).toBeHidden();
    await page.getByTestId("ask-button").click({ force: true });
    await expect(page.getByTestId("unchecked-safety")).toContainText(SHORT);
    await page.getByTestId("question-input").fill("how much is a visit?");
    await expect(page.getByTestId("unchecked-safety")).toBeHidden();
  });
});
test("a second press on Ask while the answer is made does nothing: no second question, and no keyboard over the answer", async ({ page }) => {
  await openAsk(page);
  await streamAnswers(page);
  let safety = 0; page.on("request", (r) => { if (r.url().endsWith("/api/safety")) safety++; });
  await type(page, FEE);
  await expect(page.getByTestId("step-text")).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.getByTestId("ask-button").dispatchEvent("click");
  await page.waitForTimeout(200);
  await expect(page.getByTestId("question-input")).not.toBeFocused();
  await expect(page.getByTestId("ask-button")).toHaveAttribute("aria-disabled", "true");
  expect(safety).toBe(1);
  await expect(page.locator(".asked")).toHaveCount(1);
});
test("the line of a danger typed meanwhile stays when the running answer fails, and the words typed are kept", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await type(page, "I smell gas");
  await expect(page.getByTestId("safety")).toBeVisible();
  await s.lose();
  await expect(page.getByTestId("error-message")).toBeVisible();
  await expect(page.getByTestId("safety")).toBeVisible();
  await expect(page.getByTestId("question-input")).toHaveValue("I smell gas");
});

test("nothing moves under a finger when the pages' text arrives late", async ({ page }) => {
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await page.route("**/docs/pages.json", async (r) => { await held; await r.continue(); });
  await page.goto("/?example=ex-warranty-length");
  await expect(page.getByTestId("ask-live")).toBeVisible();
  const before = await top(page, "[data-testid=ask-live]");
  const arrived = page.waitForResponse("**/docs/pages.json"); go(); await arrived; await page.waitForTimeout(400);
  expect(await top(page, "[data-testid=ask-live]")).toBe(before);
});

test("after an answer that was cut off, 'Talk to a person' names the question the server knows", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  let sent: { request_id?: string } = {};
  await page.route("**/api/handoff", (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { message: "I've passed this to the support team." } }); });
  await type(page, FEE);
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }], request_id: "r-cut" }, { event: "point", part: POINTS[0] }); await s.lose();
  await page.getByTestId("handoff-aside").getByRole("button").click();
  await expect(page.getByTestId("handoff-card")).toBeVisible();
  expect(sent.request_id).toBe("r-cut");
});

test("a reply that breaks off before its first point does not say that the visitor is offline", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }); await s.lose();
  await expect(page.getByTestId("error-message")).toContainText("Something went wrong on our side.");
  await expect(page.getByTestId("offline-message")).toHaveCount(0);
  await expect(page.getByTestId("retry")).toBeVisible();
  await expect(page.getByTestId("question-input")).toHaveValue(FEE);
});

test("an answer that arrived while another screen was open is still there after a reload", async ({ page, isMobile }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await openSidebar(page, isMobile); await page.locator('.nav-item[data-screen="documents"]').click();
  await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
  await s.send({ event: "point", part: POINTS[0] }, wholeAnswer(POINTS.slice(0, 1)));
  await page.waitForTimeout(200);
  await page.reload();
  await openSidebar(page, isMobile); await page.locator('.nav-item[data-screen="ask"]').click();
  await expect(page.getByTestId("answer-status")).toHaveText("Answered, with sources");
  await expect(page.getByTestId("reload-note")).toHaveCount(0);
});

test("a slow screen does not take the place of the one opened after it", async ({ page, isMobile }) => {
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await page.route("**/api/handoffs**", async (r) => { await held; await r.continue(); });
  await openAsk(page);
  await openSidebar(page, isMobile); await page.locator('.nav-item[data-screen="inbox"]').click();
  await openSidebar(page, isMobile); await page.locator('.nav-item[data-screen="how"]').click();
  await expect(page.getByRole("heading", { level: 1, name: "How it works" })).toBeVisible();
  const arrived = page.waitForResponse("**/api/handoffs**"); go(); await arrived; await page.waitForTimeout(300);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How it works");
});

test("a reply that never comes ends the wait, with a way to try again", async ({ page }) => {
  await page.clock.install();
  await openAsk(page);
  await streamAnswers(page);
  await type(page, FEE);
  await expect(page.getByTestId("step-text")).toBeVisible();
  await page.clock.runFor(52_000);
  await expect(page.getByTestId("step-text"), "the server may still be at work").toBeVisible();
  await page.clock.runFor(9_000);
  await expect(page.getByTestId("error-message")).toContainText("Something went wrong on our side.");
  await expect(page.getByTestId("retry")).toBeVisible();
  await expect(page.getByTestId("question-input")).toHaveValue(FEE);
});
test("a reply that stops coming after its first point ends as one that was cut off", async ({ page }) => {
  await page.clock.install();
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await s.send({ event: "point", part: POINTS[0] });
  await page.clock.runFor(61_000);
  await expect(page.getByTestId("left-out")).toContainText("The connection stopped before it was complete.");
  await expect(page.locator(".point")).toHaveCount(1);
  await expect(page.getByTestId("retry")).toBeVisible();
});

test("a reload while a danger question waits keeps the safety box", async ({ page }) => {
  await openAsk(page);
  await streamAnswers(page);
  await type(page, "I smell gas");
  await expect(page.getByTestId("safety")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("reload-note")).toBeVisible();
  await expect(page.getByTestId("safety")).toContainText("leave the building");
  await expect(page.getByTestId("foot-safety"), "the safety words stand on the screen once").toHaveCount(0);
});

test("examples that cannot be loaded say so, and can be tried again", async ({ page }) => {
  let fails = 2;
  await page.route("**/api/examples", (r) => (fails-- > 0 ? r.fulfill({ status: 500, body: "" }) : r.fallback()));
  await openAsk(page);
  const box = page.locator("#example-groups"), again = box.getByRole("button", { name: "Try again" }), said = page.getByTestId("announce").getByText("Something went wrong on our side.");
  await expect(box.locator("p"), "no example is there to try").toHaveText("Something went wrong on our side.");
  await expect(box.locator(".skeleton")).toHaveCount(0);
  await expect(said, "a screen reader hears it once").toHaveCount(1);
  await expect(box.locator("[role=alert], [role=status], [aria-live]")).toHaveCount(0);
  await again.focus(); await page.keyboard.press("Enter");
  await expect(said, "a second failure is said too").toHaveCount(2);
  await expect(again, "the keyboard stays on the button").toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("example").first()).toBeFocused();
  await expect(said).toHaveCount(2);
});

test("examples that fail while an answer has folded them away are not read out over it", async ({ page }) => {
  await openAsk(page);
  await streamAnswers(page);
  await type(page, "I smell gas");
  await expect(page.getByTestId("safety")).toBeVisible();
  await page.route("**/api/examples", (r) => r.fulfill({ status: 500, body: "" }));
  const failed = page.waitForResponse("**/api/examples");
  await page.reload(); await failed;
  await expect(page.locator("#example-groups .message")).toHaveCount(1);
  await expect(page.getByTestId("announce").getByText("Something went wrong")).toHaveCount(0);
});

test("offline, the examples come once the connection is back", async ({ page, context }) => {
  let cut = true;
  await page.route("**/api/examples", async (r) => { if (!cut) return r.fallback(); cut = false; await context.setOffline(true); await r.abort("internetdisconnected"); });
  await openAsk(page);
  const box = page.locator("#example-groups"), again = box.getByRole("button", { name: "Try again" }), words = "You're offline. Examples need a connection too.";
  await expect(box.locator("p")).toHaveText(words);
  await expect(page.getByTestId("announce").getByText(words)).toHaveCount(1);
  await again.click();
  await expect(box.locator("p"), "still offline").toHaveText(words);
  await context.setOffline(false);
  await again.click();
  await expect(page.getByTestId("example").first()).toBeVisible();
  await expect(again).toHaveCount(0);
});

test("an answer stays as it is when the examples come later: no lost tap, no lost place for the keyboard", async ({ page }) => {
  let go!: () => void; const late = new Promise<void>((ok) => { go = ok; });
  await page.route("**/api/examples", async (r) => { await late; await r.fallback(); });
  const names = page.waitForResponse("**/docs/manifest.json");
  await openAsk(page); await names;
  const server = await streamAnswers(page);
  await type(page, FEE);
  await server.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] });
  const mark = page.getByTestId("cite-mark").first();
  await mark.focus(); await mark.evaluate((el) => el.setAttribute("data-same", "yes"));
  go();
  await expect(page.getByTestId("example")).not.toHaveCount(0);
  await page.waitForTimeout(200);
  await expect(mark).toHaveAttribute("data-same", "yes");
  await expect(mark).toBeFocused();
});

test("an answer that came before the list of documents gets their names once it is there", async ({ page }) => {
  let go!: () => void; const late = new Promise<void>((ok) => { go = ok; });
  await page.route("**/docs/manifest.json", async (r) => { await late; await r.fallback(); });
  await openAsk(page);
  const server = await streamAnswers(page);
  await type(page, FEE);
  await server.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] });
  await expect(page.getByTestId("pages-found")).toContainText("Document 5");
  go();
  await expect(page.getByTestId("pages-found")).toContainText("Price list 2026");
});

test("no figure is split over two lines, on any screen, at any width", async ({ page }) => {
  test.setTimeout(90_000);
  const split = () => page.evaluate(() => {
    const out: string[] = [], walk = document.createTreeWalker(document.querySelector("#main")!, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.parentElement!.checkVisibility()) continue;
      for (const m of n.nodeValue!.matchAll(/(?:US)?\$?\d[\d.,]*\d%?|(?:US)?\$\d/g)) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        if (new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1) out.push(`${m[0]} in "${n.nodeValue!.trim().slice(0, 40)}"`);
      }
    }
    return out;
  });
  const bad: string[] = [], wide: string[] = [];
  for (const path of ["/report", "/how-it-works", "/inbox", "/documents", "/?example=ex-warranty-length"]) {
    await page.goto(path); await page.waitForLoadState("networkidle");
    for (const d of await page.locator("#main details:not([open]) > summary").all()) if (await d.isVisible()) await d.click();
    for (const width of [320, 390, 768, 860, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      bad.push(...(await split()).map((b) => `${path} ${width}: ${b}`));
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) wide.push(`${path} ${width}`);
    }
  }
  expect(bad).toEqual([]);
  expect(wide, "nothing runs off the screen for it").toEqual([]);
});

test("a hovered inbox card keeps its 'Example' tag in sight, and no round corner stands inside an open one", async ({ page, isMobile }) => {
  test.skip(isMobile, "a finger does not hover");
  await page.goto("/inbox");
  const row = page.locator(".inbox-card summary").first(), ground = (sel: string) => row.evaluate((el, s) => getComputedStyle(s ? el.querySelector(s)! : el).backgroundColor, sel);
  await row.hover(); await page.waitForTimeout(250);
  expect(await ground(".example-label")).not.toBe(await ground(""));
  await row.click();
  expect(await row.evaluate((el) => getComputedStyle(el).borderBottomLeftRadius)).toBe("0px");
});

test("the first point does not move when the answer is complete", async ({ page }) => {
  await openAsk(page);
  const s = await streamAnswers(page);
  await type(page, FEE);
  await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] });
  const before = await top(page, ".point");
  await s.send(wholeAnswer(POINTS.slice(0, 1)));
  await expect(page.getByTestId("answer-status")).toBeVisible();
  expect(await top(page, ".point")).toBe(before);
});

test("How it works says which complaints reach a person", async ({ page }) => {
  await page.goto("/how-it-works");
  await expect(page.locator("dd").filter({ hasText: "For a direct request" })).toContainText("A complaint that a repair failed again is answered with the warranty rules.");
});

// 2 January 2027, the second fresh reviewer: what was asked and what was answered stays on the page whatever goes wrong after it.
const BACK = new Date(Date.now() + 36e5).toISOString();
const answerWith = (page: Page, json: object, status = 200) => page.route("**/api/ask", (r) => r.fulfill({ status, json: { request_id: "r1", model: "anthropic:claude-sonnet-5-6", live_left: 4, nearest: [], dropped: 0, ...json } }));
const noPerson = (page: Page, status: number, message: string) => page.route("**/api/handoff", (r) => (status ? r.fulfill({ status, json: { message } }) : r.abort("internetdisconnected")));
test.describe("'Talk to a person' that fails keeps the answer", () => {
  for (const [name, status, testid, words] of [["a fault", 500, "error-message", "Something went wrong on our side."], ["no connection", 0, "offline-message", "offline"], ["the day's hand-offs used up", 429, "limit-message", "That is enough hand-offs for today."]] as const)
    test(`${name}: the error stands by the button, and a reload keeps the answer`, async ({ page }) => {
      await answerWith(page, { status: "answered", parts: POINTS.slice(0, 2) }); await openAsk(page); await type(page, FEE);
      await expect(page.locator(".point")).toHaveCount(2);
      await noPerson(page, status, `${words} More words.`);
      const button = page.getByTestId("handoff-aside").getByRole("button", { name: "Talk to a person" });
      await button.click();
      const box = page.getByTestId("handoff-aside").getByTestId(testid);
      await expect(box).toContainText(words); await expect(box).toBeInViewport(); await expect(box).toBeFocused();
      await expect(page.locator(".asked")).toContainText(FEE);
      await expect(page.locator(".point")).toHaveCount(2);
      await expect(page.getByTestId("source").first()).toBeAttached();
      await expect(box.getByRole("button", { name: "Try again" })).toHaveCount(status === 429 ? 0 : 1);
      await page.reload();
      await expect(page.locator(".point")).toHaveCount(2);
      await expect(page.locator(".asked")).toContainText(FEE);
      await expect(page.getByTestId(testid), "an old error is not kept").toHaveCount(0);
      await noPerson(page, 200, "I've passed this to the support team.");
      await button.click();
      await expect(page.getByTestId("handoff-card")).toContainText("I've passed this to the support team.");
    });
  test("the offer after two misses, and under an answer that was not found", async ({ page }) => {
    await answerWith(page, { status: "not_in_documents", parts: [] }); await openAsk(page);
    await type(page, "Boats?"); await expect(page.getByTestId("not-in-docs")).toBeVisible();
    await noPerson(page, 500, "Something went wrong on our side.");
    await page.getByTestId("answer").getByRole("button", { name: "Talk to a person" }).click();
    await expect(page.getByTestId("error-message")).toBeFocused();
    await expect(page.locator(".asked")).toContainText("Boats?"); await expect(page.getByTestId("not-in-docs")).toBeVisible();
    await type(page, "Planes?"); await expect(page.locator(".asked")).toContainText("Planes?"); await expect(page.getByTestId("error-message")).toHaveCount(0);
    await page.getByTestId("offer-accept").click();
    await expect(page.getByTestId("error-message")).toBeFocused();
    await expect(page.locator(".asked")).toContainText("Planes?"); await expect(page.getByTestId("offer-accept")).toBeVisible();
    await page.reload(); await expect(page.locator(".asked")).toContainText("Planes?");
  });
});

test.describe("the day's questions run out while something else was typed", () => {
  const slowLimit = async (page: Page) => { let go = () => {}; const held = new Promise<void>((r) => (go = r)); await page.route("**/api/ask", async (r) => { await held; await r.fulfill({ status: 429, json: { message: "x", live_left: 0, back_at: BACK } }); }); return go; };
  const used = (page: Page) => page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: BACK, live_left: 0, checked_at: null, check_ok: null } }));
  for (const first of [false, true]) test(`the question just asked stays above the message${first ? ", and so does the answer before it" : ""}`, async ({ page }) => {
    await openAsk(page);
    if (first) { await answerWith(page, { status: "answered", parts: POINTS.slice(0, 2) }); await type(page, FEE); await expect(page.locator(".point")).toHaveCount(2); }
    const go = await slowLimit(page);
    await type(page, "How long is labour covered?");
    await expect(page.getByTestId("step-text")).toBeVisible();
    await page.getByTestId("question-input").fill("and parts?");
    await used(page); go();
    await expect(page.locator("#composer")).toHaveClass(/resting/);
    const kept = page.getByTestId("unasked");
    await expect(kept).toHaveText("You asked: How long is labour covered?"); await expect(kept).toBeInViewport();
    expect((await kept.boundingBox())!.y).toBeLessThan((await page.getByTestId("live-left").boundingBox())!.y);
    await expect(page.locator(".point")).toHaveCount(first ? 2 : 0);
    await page.reload();
    await expect(kept).toHaveText("You asked: How long is labour covered?");
  });
  test("a long question stands in three lines under an answer, and the rest of it can be reached", async ({ page }) => {
    await openAsk(page); await answerWith(page, { status: "answered", parts: POINTS.slice(0, 2) }); await type(page, FEE); await expect(page.locator(".point")).toHaveCount(2);
    const go = await slowLimit(page), question = "How long is labour covered after you repair a dishwasher, and does the same hold for parts? ".repeat(3).trim().slice(0, 300);
    await type(page, question); await expect(page.getByTestId("step-text")).toBeVisible(); await page.getByTestId("question-input").fill("and parts?"); await used(page); go();
    const kept = page.getByTestId("unasked"); await expect(kept).toContainText(question);
    const at = await kept.evaluate((el) => ({ lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight), cut: el.scrollHeight > el.clientHeight + 1, tab: el.tabIndex }));
    expect(at.lines).toBeLessThan(3.2); expect(at.tab, "the keyboard can scroll it when it is cut, and passes it when it is whole").toBe(at.cut ? 0 : -1);
  });
  test("with nothing else typed the question goes back in the box, and is not said twice", async ({ page }) => {
    await openAsk(page); const go = await slowLimit(page); await type(page, FEE); await expect(page.getByTestId("step-text")).toBeVisible(); await used(page); go();
    await expect(page.locator("#composer")).toHaveClass(/resting/);
    await expect(page.getByTestId("unasked")).toBeHidden(); await expect(page.getByTestId("question-input")).toHaveValue(FEE);
  });
});

test.describe("a danger in a text that is too long to ask", () => {
  const LONG = `My husband was cleaning behind the dryer ${"and he moved the boxes and the basket and the old shelf ".repeat(6)}and now I smell gas in the kitchen`;
  const ask = (page: Page) => page.getByTestId("ask-button").click({ force: true });
  test("nothing that is typed leaves the page before Ask is pressed", async ({ page }) => {
    await openAskSettled(page);
    const sent: string[] = []; page.on("request", (r) => { if (r.method() !== "GET" || /smell/i.test(r.url())) sent.push(r.url()); });
    const box = page.getByTestId("question-input");
    await box.fill(LONG); await box.press("End"); await box.pressSequentially(" please help"); await page.waitForTimeout(1200);
    expect(sent).toEqual([]); await expect(page.getByTestId("safety")).toHaveCount(0);
    await expect(page.locator("#chars")).toContainText("Shorten it to ask.");
    await ask(page); await expect(page.getByTestId("safety")).toBeVisible();
    expect(sent.map((u) => new URL(u).pathname), "looked at once, and never asked as a question").toEqual(["/api/safety"]);
  });
  test("has its line when Ask is pressed, before and after an answer, and it goes when the text is short", async ({ page }) => {
    await openAskSettled(page);
    const box = page.getByTestId("question-input");
    await box.fill(LONG); await expect(page.getByTestId("ask-button")).toHaveAttribute("aria-disabled", "true"); await ask(page);
    await expect(page.getByTestId("safety")).toContainText("leave the building"); await expect(page.getByTestId("safety")).toBeInViewport();
    await expect(box).toHaveValue(LONG);
    await box.press("End"); await box.pressSequentially(" now"); await expect(page.getByTestId("safety"), "more words do not take it away").toHaveCount(1);
    await box.fill("What does an evening visit cost?");
    await expect(page.getByTestId("safety")).toHaveCount(0); await expect(page.getByTestId("ask-button")).toHaveAttribute("aria-disabled", "false");
    await answerWith(page, { status: "answered", parts: POINTS.slice(0, 2) }); await type(page, FEE); await expect(page.locator(".point")).toHaveCount(2);
    await box.fill(LONG); await ask(page);
    await expect(page.getByTestId("safety")).toHaveCount(1); await expect(page.getByTestId("safety")).toBeInViewport(); await expect(page.locator(".point")).toHaveCount(2);
  });
  test("has its line while an answer loads, which is not lost", async ({ page }) => {
    await openAsk(page);
    const s = await streamAnswers(page);
    await type(page, FEE); await expect(page.getByTestId("step-text")).toBeVisible();
    await page.getByTestId("question-input").fill(LONG); await ask(page);
    await expect(page.getByTestId("safety")).toContainText("leave the building");
    await s.send({ event: "point", part: POINTS[0] }, wholeAnswer(POINTS.slice(0, 1)));
    await expect(page.locator(".point")).toHaveCount(1); await expect(page.getByTestId("safety")).toHaveCount(1);
  });
  test("keeps its line when another screen was open in between", async ({ page }) => {
    await openAskSettled(page);
    await page.getByTestId("question-input").fill(LONG); await ask(page); await expect(page.getByTestId("safety")).toBeVisible();
    await page.evaluate(() => { location.hash = "#/documents"; }); await page.goBack();
    await expect(page.getByTestId("question-input")).toHaveValue(LONG); await expect(page.getByTestId("safety")).toBeVisible();
  });
  test("a long text without a danger has none", async ({ page }) => {
    await openAskSettled(page);
    const asked = page.waitForResponse("**/api/safety");
    await page.getByTestId("question-input").fill("What does an evening visit cost? ".repeat(12)); await ask(page); await asked;
    await page.waitForTimeout(200); await expect(page.getByTestId("safety")).toHaveCount(0);
  });
});

test("the mark after a sum stays with it, at every width", async ({ page }) => {
  await answerWith(page, { status: "answered", parts: [{ ...POINTS[0], text: "You pay $59.50, because 50% of $119 = $59.50, and no more.", sums: ["1 hour 30 minutes is 3 blocks; 3 × $47.50 = $142.50", "$142.50 + $60 = $202.50", "$202.50 - $89 = $113.50"] }] });
  await openAsk(page); await type(page, FEE);
  await expect(page.getByTestId("worked-out")).toContainText("= $142.50; $142.50 + $60 = $202.50; $202.50 - $89 = $113.50");
  const loose = await page.locator(".point, .worked-out").evaluateAll((els) => els.flatMap((el) => [...el.childNodes].filter((n) => n.nodeType === 3 && /^[.,;:!?]/.test(n.textContent ?? "")).map((n) => n.textContent)));
  expect(loose).toEqual([]);
});
