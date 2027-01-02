import { expect, type Page } from "@playwright/test";
import company from "../config/company.json" with { type: "json" };
import { test, THEMES, openAsk, openAskSettled, openExamples, tapExample } from "./helpers.ts";

// The nine choices agreed on 2026-12-30, on the screens. The server's side: test/worker/choices-2026-12-30.test.ts.
const BACK = "2026-12-31T00:00:00.000Z";
const base = { request_id: "r", parts: [], model: "anthropic:claude-sonnet-5-6", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5, live_left: 4 };
const part = { text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] };
const reply = (page: Page, json: object, status = 200) => page.route("**/api/ask", (r) => r.fulfill({ status, json }));
const ask = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
const inWindow = (page: Page, id: string) => page.getByTestId(id).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width > 0; });

test.describe("1. a mark in the browser tab", () => {
  test("the icon is served, and stands out on a light and on a dark tab", async ({ page, request, baseURL }) => {
    await openAsk(page);
    for (const href of await page.locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll((els) => els.map((e) => e.getAttribute("href")!))) expect((await request.get(`${baseURL}${href}`)).status(), href).toBe(200);
    for (const tab of ["#FFFFFF", "#DEE1E6", "#35363A", "#1F1F1F"]) {
      const far = await page.evaluate(async (ground) => {
        const img = new Image(); img.src = "/icon-96.png"; await img.decode();
        const c = Object.assign(document.createElement("canvas"), { width: 16, height: 16 }), x = c.getContext("2d")!;
        x.fillStyle = ground; x.fillRect(0, 0, 16, 16); const g = [...x.getImageData(0, 0, 1, 1).data]; x.drawImage(img, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 16, 16).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i]! - g[0]!, d[i + 1]! - g[1]!, d[i + 2]! - g[2]!) > 90) n++;
        return n / 256;
      }, tab);
      expect(far, `share of the 16 px mark that differs clearly from a ${tab} tab`).toBeGreaterThan(0.6);
    }
  });
});

test.describe("2. nothing found", () => {
  test("it says so, says what helps, and links the nearest pages, which open beside the answer", async ({ page }) => {
    await reply(page, { ...base, status: "not_in_documents", nearest: [{ doc_id: 1, page: 2 }, { doc_id: 13, page: 1 }] });
    await openAsk(page); await ask(page, "Do you repair garden sheds?");
    await expect(page.getByTestId("answer-status")).toHaveText("Not found in the documents");
    const box = page.getByTestId("not-in-docs");
    await expect(box).toContainText("I couldn't find this in the documents.");
    await expect(box).toContainText("They cover repairs, prices, warranties, bookings, error codes and the company's own rules. If your question is about one of these, try it in other words.");
    await expect(box.getByTestId("nearest").getByRole("heading")).toHaveText("Nearest pages");
    const links = box.getByTestId("nearest").getByRole("link");
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveText(/^.+, page\u00a02$/);
    await links.first().click();
    await expect(page).toHaveURL(/\/documents\/1\/2$/);
    await expect(page.getByTestId("page-view")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("not-in-docs")).toBeVisible();
  });
  test("the saved examples show the nearest pages too", async ({ page }) => {
    await openAsk(page); await openExamples(page); await page.locator('[data-testid=example][data-group="Not found in the documents"]').nth(1).click(); await expect(page.getByTestId("nearest")).toBeVisible(); // the first one has no page near it
    expect(await page.getByTestId("nearest").getByRole("link").count()).toBeGreaterThan(0);
  });
});

test.describe("3. a point that fails its check", () => {
  for (const [dropped, words] of [[1, "I left out one point, because I couldn't confirm it."], [2, "I left out 2 points, because I couldn't confirm them."]] as const) test(`${dropped} left out: the answer says so`, async ({ page }) => {
    await reply(page, { ...base, status: "answered", parts: [part], dropped });
    await openAsk(page); await ask(page, "How long is the labour warranty?");
    await expect(page.getByTestId("left-out")).toHaveText(words);
  });
  test("an answer to only part of the question says so; a whole one says nothing", async ({ page }) => {
    await reply(page, { ...base, status: "answered", parts: [part], dropped: 0, partial: true });
    await openAsk(page); await ask(page, "How long is the labour warranty, and do you repair sheds?");
    await expect(page.getByTestId("left-out")).toHaveText("The pages I found don't cover all of your question.");
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("left-out")).toHaveCount(0);
  });
  test("nothing passes: held back, with its pages, and never 'not found'", async ({ page }) => {
    await reply(page, { ...base, status: "unchecked", message: "x", nearest: [{ doc_id: 2, page: 1 }] });
    await openAsk(page); await ask(page, "How long is the labour warranty?");
    await expect(page.getByTestId("answer-status")).toHaveText("Answer held back");
    const box = page.getByTestId("held-back");
    await expect(box).toContainText("I found pages about this, but I couldn't check my answer against them.");
    await expect(box).toContainText("So I'm not showing it. You can read the pages, or pass your question to a person.");
    await expect(box.getByRole("heading")).toHaveText("The pages");
    await expect(box.getByRole("button", { name: "Talk to a person" })).toBeVisible();
    await expect(page.getByTestId("answer")).not.toContainText(/not found/i);
  });
});

test.describe("4. danger first", () => {
  test("the company's line comes first, word for word, linked to its page; then the hand-off (the real server)", async ({ page }) => {
    await openAsk(page); await ask(page, "I smell gas in my kitchen");
    const safety = page.getByTestId("safety");
    await expect(safety).toHaveAttribute("role", "alert");
    await expect(safety.getByRole("heading")).toHaveText("First, get safe");
    await expect(safety.locator("p").first()).toHaveText(company.safety.danger.text);
    await expect(page.getByTestId("handoff-card")).toContainText("This is a demo, so nobody has been told.");
    expect((await safety.getByRole("link").first().boundingBox())!.y, "what to do comes before who was told, in the one box").toBeLessThan((await page.getByTestId("handoff-card").boundingBox())!.y);
    expect(await inWindow(page, "safety"), "seen without scrolling").toBe(true);
    await safety.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/documents\/6\/3\?hl=/);
    await expect(page.getByTestId("page-text").locator("mark").first()).toBeAttached();
    await page.goto("/inbox");
    const card = page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") });
    await expect(card.locator("summary")).toContainText("I smell gas in my kitchen");
    await expect(card.locator("summary")).toContainText("Urgent: danger reported");
  });
  test("when it could not be passed on, it does not say that it was", async ({ page }) => {
    await reply(page, { ...base, status: "handoff", reason: "danger", safety: company.safety.danger, handed_off: false, message: "If this is happening now, get safe first, then call your local emergency number." });
    await openAsk(page); await ask(page, "my dryer is on fire");
    await expect(page.getByTestId("safety")).toBeVisible();
    await expect(page.getByTestId("answer")).not.toContainText(/I'll also pass this|I've passed this/);
    await expect(page.getByTestId("handoff-card")).toContainText("nobody has been told");
    await expect(page.getByTestId("answer").getByRole("link", { name: /staff inbox/i })).toHaveCount(0);
  });
});

test.describe("5. one line for each reason, the demo note once", () => {
  test("the damage example", async ({ page }) => {
    await openAsk(page);
    await page.locator('[data-testid=example][data-group="Talk to a person"]').nth(1).click();
    const card = page.getByTestId("handoff-card");
    await expect(card.getByRole("heading")).toHaveText("I'm sorry about that. A person handles complaints and damage, so I've passed this to the support team.");
    await expect(card).toContainText("Sent to the demo inbox: no real team sees it. A real version first asks how to reach you.");
    expect((await page.getByTestId("answer").innerText()).match(/demo/gi)!.length, "the note, the button and the example's own line").toBeLessThanOrEqual(3);
  });
  test("the server's words are shown for a booking", async ({ page }) => {
    await reply(page, { ...base, status: "handoff", reason: "booking", message: "The support team changes and cancels bookings, so I've passed this to them." });
    await openAsk(page); await ask(page, "Cancel my visit please");
    await expect(page.getByTestId("handoff-card").getByRole("heading")).toHaveText("The support team changes and cancels bookings, so I've passed this to them.");
  });
  test("under an answer, the button says what is passed on", async ({ page }) => {
    await openAsk(page); await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("handoff-aside")).toContainText("Pass your question and this answer to the support team.");
    await expect(page.getByTestId("handoff-aside")).not.toContainText("sends nothing");
  });
});

test.describe("6. live questions used up", () => {
  test.use({ timezoneId: "Asia/Singapore", locale: "en-GB" });
  const PAUSED = "Today's live questions are used up. They are back tomorrow at 08:00 your time. The examples still work.";
  const USED = "You have asked your live questions for today. They are back tomorrow at 08:00 your time. The examples still work.";
  const NOON = new Date("2026-12-30T04:00:00Z"); // midday in Singapore, the day before BACK
  test.beforeEach(({ page }) => page.clock.setFixedTime(NOON));
  const atRest = async (page: Page, words: string) => {
    await expect(page.getByTestId("live-left")).toHaveText(words);
    await expect(page.getByTestId("live-left")).toBeVisible();
    await expect(page.getByTestId("question-input")).toBeDisabled();
    await expect(page.getByTestId("ask-button")).toBeDisabled();
    await expect(page.locator(".message"), "one message, not two").toHaveCount(0);
  };
  const status = (page: Page, json: object) => page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", back_at: BACK, live_left: 5, checked_at: null, check_ok: null, ...json } }));
  test("paused: one message with the visitor's own time, the box at rest, the examples open and working", async ({ page }) => {
    await status(page, { state: "paused" });
    await openAsk(page); await atRest(page, PAUSED);
    await expect(page.getByTestId("status-line")).toHaveText("Paused until 08:00 tomorrow");
    await tapExample(page, "Answered with a source");
    await expect(page.getByTestId("ask-live"), "a live question cannot be asked").toBeHidden();
    await atRest(page, PAUSED);
    expect(await inWindow(page, "live-left"), "in sight under an answer too").toBe(true);
  });
  test("paused: Ask this live stays away when the window changes between a phone's width and a laptop's", async ({ page }) => {
    await status(page, { state: "paused" });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    for (const [width, inRow] of [[1280, true], [390, false], [1280, true]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => page.getByTestId("ask-live").evaluate((b) => !!b.closest(".asked-row")), "the reply is drawn again for this width").toBe(inRow);
      await expect(page.getByTestId("ask-live"), "a live question cannot be asked").toBeHidden();
    }
  });
  test("nothing of the page shows under the resting box", async ({ page }) => {
    await status(page, { state: "paused" });
    await openAsk(page); await tapExample(page, "Answered with a source"); await atRest(page, PAUSED);
    const png = (await page.screenshot()).toString("base64"); // the whole window: a clipped strip can reach one pixel past its edge
    const colours = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }), x = c.getContext("2d")!; x.drawImage(img, 0, 0);
      const d = x.getImageData(0, img.height - 2, img.width, 2).data, seen = new Set<string>();
      for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]! >> 3},${d[i + 1]! >> 3},${d[i + 2]! >> 3}`);
      return seen.size;
    }, png);
    expect(colours, "colours in the two lowest lines of pixels").toBe(1);
  });
  test("the same screen once a visitor's five are used", async ({ page }) => {
    await status(page, { live_left: 0 });
    await openAsk(page); await atRest(page, USED);
  });
  for (const [code, body, words] of [[429, { message: "x", live_left: 0, back_at: BACK }, USED], [503, { message: "x", paused: true, reason: "cap", back_at: BACK }, PAUSED]] as const) test(`found out by asking (${code}): the question is kept, and keyboard and screen reader land on the message`, async ({ page }) => {
    await status(page, code === 503 ? {} : {});
    await openAskSettled(page);
    await status(page, code === 503 ? { state: "paused" } : { live_left: 0 });
    await reply(page, body, code);
    await ask(page, "What is the call-out fee?");
    await atRest(page, words);
    await expect(page.getByTestId("question-input")).toHaveValue("What is the call-out fee?");
    await expect(page.locator("#chars"), "nothing can be typed, so nothing is counted").toHaveText("");
    await expect(page.locator("#examples"), "the message says the examples still work").toHaveAttribute("open", "");
    await expect(page.getByTestId("live-left")).toBeFocused();
    expect(await inWindow(page, "live-left")).toBe(true);
    await expect(page.locator("[data-testid=example]").first()).toBeEnabled();
  });
  test("asked from under an example: the example's answer stays", async ({ page }) => {
    await status(page, {}); await openAskSettled(page); await tapExample(page, "Answered with a source");
    await status(page, { live_left: 0 }); await reply(page, { message: "x", live_left: 0, back_at: BACK }, 429);
    await page.getByTestId("ask-live").click();
    await atRest(page, USED);
    await expect(page.getByTestId("source").first()).toBeVisible();
  });
  test("when they are back, the box wakes by itself, with what was typed", async ({ page }) => {
    await page.clock.install({ time: NOON });
    let json: object = { state: "ok", live_left: 5 };
    await page.route("**/api/status", (r) => r.fulfill({ json: { back_at: BACK, checked_at: null, check_ok: null, ...json } }));
    await openAskSettled(page);
    await page.getByTestId("question-input").fill("What is the call-out fee?");
    json = { state: "paused", live_left: 5 }; await reply(page, { message: "x", paused: true, back_at: BACK }, 503);
    await page.getByTestId("ask-button").click();
    await atRest(page, PAUSED);
    json = { state: "ok", live_left: 5 };
    await page.clock.runFor(61_000);
    await expect(page.getByTestId("question-input")).toBeEnabled();
    await expect(page.getByTestId("question-input")).toHaveValue("What is the call-out fee?");
    await expect(page.getByTestId("live-left")).toContainText("5 live questions left today");
  });
  for (const [zone, now, words] of [["America/Los_Angeles", "2026-12-30T15:00:00Z", "at 16:00"], ["Asia/Kolkata", "2026-12-30T08:30:00Z", "tomorrow at 05:30"], ["Pacific/Kiritimati", "2026-12-30T04:00:00Z", "tomorrow at 14:00"]] as const) test.describe(zone, () => {
    test.use({ timezoneId: zone });
    test(`it says which day: ${words}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(now)); await status(page, { state: "paused" }); await openAsk(page);
      await expect(page.getByTestId("live-left")).toHaveText(`Today's live questions are used up. They are back ${words} your time. The examples still work.`);
    });
  });
  test("a visitor's five: after the return time a lost check never says 'tomorrow' again, and the footer recovers", async ({ page }) => {
    await page.clock.install({ time: NOON });
    await status(page, { live_left: 0 }); await openAsk(page); await atRest(page, USED);
    await page.route("**/api/status", (r) => r.abort());
    await page.clock.setSystemTime(new Date("2026-12-31T00:00:30Z")); await page.clock.runFor(61_000);
    await expect(page.getByTestId("question-input")).toBeEnabled();
    await expect(page.getByTestId("live-left")).not.toContainText("tomorrow");
    await status(page, { live_left: 5, state: "standby", standby_since: "2026-12-14" }); await page.clock.runFor(61_000);
    await expect(page.getByTestId("live-left")).toContainText("5 live questions left today");
    await expect(page.locator("[data-testid=status-line]")).toHaveText("Standby model in use");
  });
  test("one lost status check does not wake a paused box; once the time has come, it does", async ({ page }) => {
    await page.clock.install({ time: NOON });
    await status(page, { state: "paused" }); await openAsk(page); await atRest(page, PAUSED);
    await page.route("**/api/status", (r) => r.abort());
    await page.clock.runFor(61_000); await atRest(page, PAUSED);
    await page.clock.setSystemTime(new Date("2026-12-31T00:00:30Z")); await page.clock.runFor(61_000);
    await expect(page.getByTestId("question-input")).toBeEnabled();
  });
  test("the message can be read in both themes, at rest or not", async ({ page }) => {
    await status(page, { state: "paused" });
    for (const colorScheme of THEMES) {
      await page.emulateMedia({ colorScheme }); await openAsk(page); await atRest(page, PAUSED);
      const ratio = await page.getByTestId("live-left").evaluate((el) => {
        const lum = (c: string) => { const [r, g, b] = c.match(/[\d.]+/g)!.map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        const a = lum(getComputedStyle(el).color), b = lum(getComputedStyle(document.querySelector(".band")!).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(ratio, colorScheme).toBeGreaterThan(4.5);
    }
  });
});

test.describe("when a request for a person cannot be stored", () => {
  test("the offer can be tried again, and works once the server is back", async ({ page }) => {
    await reply(page, { ...base, status: "not_in_documents" }); await openAsk(page);
    for (const q of ["Boats?", "Planes?"]) { await ask(page, q); await expect(page.getByTestId("answer")).toContainText(q); }
    await page.route("**/api/handoff", (r) => r.fulfill({ status: 502, json: { message: "Something went wrong on our side. Try again, or try an example." } }));
    await page.getByTestId("offer-accept").click();
    await expect(page.getByTestId("error-message")).toBeVisible();
    await page.route("**/api/handoff", (r) => r.fulfill({ json: { message: "I've passed this to the support team." } }));
    await page.getByTestId("error-message").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("handoff-card")).toContainText("I've passed this to the support team.");
  });
});

test.describe("the words around the answers", () => {
  test("How it works names all five kinds of answer, as the answers do", async ({ page }) => {
    await page.goto("/how-it-works");
    await expect(page.locator("main")).toContainText("The five kinds of answer");
    await expect(page.locator(".glossary .badge")).toHaveText(["Answered, with sources", "Partly answered", "Not found in the documents", "Answer held back", "Passed to a person"]);
  });
  test("a third miss does not say 'two'", async ({ page }) => {
    await reply(page, { ...base, status: "not_in_documents" }); await openAsk(page);
    for (const q of ["Boats?", "Planes?", "Trains?"]) { await ask(page, q); await expect(page.getByTestId("answer")).toContainText(q); await expect(page.getByTestId("not-in-docs")).toBeVisible(); }
    await expect(page.getByTestId("offer-person")).toHaveText("That is 3 questions in a row without an answer. Would you like me to pass this one to a person?");
  });
  test("a company that is not made up gets no demo words", async ({ page }) => {
    await page.route((u) => u.pathname === "/", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(' data-made-up="true"', ' data-made-up="false"').replace(/data-covers="[^"]*"/, 'data-covers="tours and dates"') }); });
    await reply(page, { ...base, status: "not_in_documents" }); await openAsk(page); await ask(page, "Boats?");
    await expect(page.getByTestId("not-in-docs")).toContainText("They cover tours and dates. If your question is about one of these, try it in other words.");
    await reply(page, { ...base, status: "handoff", reason: "danger", safety: company.safety.danger, handed_off: true, message: "x" }); await ask(page, "I smell gas");
    await expect(page.getByTestId("handoff-card")).toContainText("I've passed this to the support team, marked urgent.");
    await expect(page.getByTestId("handoff-card")).not.toContainText(/This is a demo|nobody has been told|could not/);
    await expect(page).not.toHaveTitle(/sample project/);
    await reply(page, { ...base, status: "handoff", reason: "danger", safety: company.safety.danger, handed_off: false }); await ask(page, "I smell gas again");
    await expect(page.getByTestId("handoff-card")).toHaveText("I could not pass this to the support team.");
    await reply(page, { ...base, status: "handoff", reason: "asked", message: "I've passed this to the support team." }); await ask(page, "A person please");
    await expect(page.getByTestId("handoff-card").getByRole("heading")).toHaveText("I've passed this to the support team.");
    await expect(page.getByTestId("handoff-card")).not.toContainText("This is a demo");
  });
});

test.describe("8. a client's own documents, without page pictures or versions", () => {
  test("the page view shows the text, marked, and the PDF; the list shows no empty group and no 'Version null'", async ({ page }) => {
    const manifest = [{ id: 2, slug: "terms", title: "Terms", audience: "customers", version: null, superseded_by: null, pages: 1, pdf_path: "docs/terms #2, 50%?.pdf", pictures: false }];
    await page.route("**/docs/manifest.json", (r) => r.fulfill({ json: manifest }));
    await page.goto("/documents");
    await expect(page.getByTestId("doc-row")).toHaveCount(1);
    await expect(page.locator("main")).not.toContainText(/null|For staff/);
    await page.goto(`/documents/2/1?hl=${encodeURIComponent("Labour (our work) 12 months")}`);
    await expect(page.getByTestId("page-text").locator("mark").first()).toBeVisible();
    await expect(page.getByTestId("page-image")).toHaveCount(0);
    await expect(page.getByTestId("page-zoom")).toHaveCount(0);
    expect(await page.getByTestId("open-pdf").evaluate((a: HTMLAnchorElement) => [decodeURIComponent(new URL(a.href).pathname), new URL(a.href).hash])).toEqual(["/docs/terms #2, 50%?.pdf", "#page=1"]);
    await expect(page.getByTestId("page-view")).not.toContainText("as printed");
    await expect(page.getByTestId("page-view").locator(".tag"), "nobody has said that it is in force").toHaveCount(0);
  });
});
