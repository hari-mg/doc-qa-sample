// The screens round of 31 December 2026 (findings of a review of how the app looks and feels). Each test was seen to fail on the version before it.
import { EXAMPLE_GROUPS } from "../src/examples.ts";
import { STATES } from "./every-state.ts";
import { openAsk, streamAnswers, tapExample, test, wholeAnswer } from "./helpers.ts";
import { expect, type Page } from "@playwright/test";

/** A real long answer: the points of the two saved answers, one after the other. */
const LONG = EXAMPLE_GROUPS[0]!.items.flatMap((i) => i.saved.parts);
const type = async (page: Page, q: string) => { await page.getByTestId("question-input").fill(q); await page.getByTestId("ask-button").click(); };
async function arriving(page: Page, count: number) {
  await openAsk(page);
  const s = await streamAnswers(page); await openAsk(page);
  await type(page, "How long is the warranty on a repair?");
  await s.send({ event: "pages", pages: [{ doc_id: 2, page: 1 }] });
  for (const part of LONG.slice(0, count)) await s.send({ event: "point", part });
  await expect(page.locator(".answer-text .point")).toHaveCount(count);
  return s;
}
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const twoFrames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test("2: the end of an answer leaves a reader where they are, scrolled or not", async ({ page }) => {
  const s = await arriving(page, 7);
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const to of [0, 300, 100_000]) {
    await page.evaluate((y) => window.scrollTo(0, y), to);
    await twoFrames(page);
  }
  const before = await scrollY(page);
  expect(before, "the reader has scrolled").toBeGreaterThan(200);
  await s.send(wholeAnswer(LONG.slice(0, 7)));
  await expect(page.getByTestId("answer")).toBeVisible();
  await twoFrames(page);
  expect(Math.abs((await scrollY(page)) - before), "the page did not move").toBeLessThanOrEqual(1);
});

test("3: while points are arriving, the line that says so stays in sight above the question box", async ({ page }) => {
  await arriving(page, LONG.length);
  await page.evaluate(() => window.scrollTo(0, 0));
  await twoFrames(page);
  const at = await page.evaluate(() => {
    const step = document.querySelector("[data-testid=step-text]")!.getBoundingClientRect(), box = document.querySelector("#composer")!.getBoundingClientRect();
    const top = document.elementFromPoint(step.left + 20, step.top + step.height / 2);
    return { stepTop: step.top, stepBottom: step.bottom, boxTop: Math.min(box.top, innerHeight), onTop: !!top?.closest("[data-testid=step-text]") };
  });
  expect(at.stepBottom, "it ends above the box").toBeLessThanOrEqual(at.boxTop + 1);
  expect(at.stepTop).toBeGreaterThan(0);
  expect(at.onTop, "nothing covers it").toBe(true);
});

/** What sticks out of the window at this width, or scrolls sideways in a box that should not. The enlarged page is meant to scroll both ways. */
const sideways = (page: Page, width: number) => page.evaluate((width) => {
  const out: string[] = [];
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${typeof e.className === "string" ? e.className : ""} "${(e.textContent ?? "").trim().slice(0, 30)}"`;
  for (const e of [document.documentElement, ...document.querySelectorAll<HTMLElement>(".pageview, .pv-scroll, .sidebar.open, .composer textarea")]) {
    if ((e as HTMLElement).checkVisibility() && e.scrollWidth > e.clientWidth + 1) out.push(`${name(e).slice(0, 40)} scrolls sideways by ${e.scrollWidth - e.clientWidth}`);
  }
  for (const e of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!e.checkVisibility({ checkVisibilityCSS: true }) || e.closest(".zoom-scroll, .sidebar:not(.open), .skip")) continue;
    const r = e.getBoundingClientRect();
    if (r.width > 1 && r.right > width + 1) out.push(`${name(e)} ends ${Math.round(r.right - width)} px out`);
  }
  return out.slice(0, 6);
}, width);

/** The browser's own text size at twice the usual, which also moves the breakpoints written in em (a font size set on the page would not). */
async function large(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
}

test.describe("4: text at 200% on a phone", () => {
  test.skip(({ browserName, isMobile }) => !(browserName === "chromium" && isMobile), "the browser's own text size setting is set through Chrome");
  for (const state of STATES.filter((s) => s.on !== "laptop")) {
    test(`nothing scrolls sideways: ${state.name}`, async ({ context }) => {
      const out: string[] = [];
      for (const width of [320, 390]) {
        const page = await context.newPage(); // a tab of its own, so nothing kept by the last width comes back
        await large(page);
        await page.setViewportSize({ width, height: 844 });
        await state.go(page);
        out.push(...(await sideways(page, width)).map((x) => `${width}: ${x}`));
        await page.close();
      }
      expect(out).toEqual([]);
    });
  }
  test("short labels and headings keep their words whole at 320 px", async ({ page }) => {
    await large(page);
    await page.setViewportSize({ width: 320, height: 700 });
    /** The words of these elements that are cut over two lines. */
    const cut = (selector: string) => page.locator(selector).evaluateAll((all) => all.flatMap((el) => {
      const out: string[] = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const word of node.textContent!.matchAll(/[^\s-]+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
        if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) out.push(word[0]);
      }
      return out;
    }));
    await arriving(page, 1);
    await expect(page.locator(".steps")).toBeVisible();
    expect(await cut(".steps"), "while the answer is made").toEqual([]);
    await openAsk(page);
    await tapExample(page, "Not found in the documents", 1);
    expect(await cut(".notice strong"), "the heading of a reply without an answer").toEqual([]);
    await page.goto("/documents/2/1");
    await expect(page.locator(".pv-meta .tag")).toBeVisible();
    expect(await cut(".pv-meta .tag"), "the document's status").toEqual([]);
  });
  test("the question box keeps room for words, with Ask under it", async ({ page }) => {
    await large(page);
    await page.setViewportSize({ width: 320, height: 844 });
    await openAsk(page);
    const box = (await page.locator("#q").boundingBox())!, ask = (await page.locator("#ask-button").boundingBox())!;
    expect(box.width).toBeGreaterThan(220);
    expect(ask.y).toBeGreaterThan(box.y + box.height - 1);
  });
});

// iPhone Safari moved the reader to the end when an answer it had just scrolled to was drawn a second time; desktop WebKit does not, so the drawing is what is checked (seen on the simulator).
test("8: a link to an example draws its answer once", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { drawn: number };
    w.drawn = 0;
    new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n instanceof HTMLElement) w.drawn += (n.matches("[data-testid=answer]") ? 1 : 0) + n.querySelectorAll("[data-testid=answer]").length; }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/?example=ex-warranty-length");
  await expect(page.getByTestId("answer")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { drawn: number }).drawn)).toBe(1);
});

// Drawing the finished answer takes the points out of the one on screen while it is built. iPhone Safari moved the reader when the page was shorter for that moment (seen on the simulator).
test("2: the page is never shorter while the finished answer is put in place", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { heights: number[] };
    w.heights = [];
    const real = Element.prototype.replaceChildren;
    Element.prototype.replaceChildren = function (this: Element, ...nodes: (Node | string)[]) {
      if (this.id === "conversation") w.heights.push(this.getBoundingClientRect().height);
      real.apply(this, nodes);
    };
  });
  const s = await arriving(page, 7);
  const before = await page.locator("#conversation").evaluate((e) => { (window as unknown as { heights: number[] }).heights.length = 0; return e.getBoundingClientRect().height; });
  await s.send(wholeAnswer(LONG.slice(0, 7)));
  await expect(page.getByTestId("answer")).toBeVisible();
  const [atSwap] = await page.evaluate(() => (window as unknown as { heights: number[] }).heights);
  expect(atSwap).toBeGreaterThanOrEqual(before - 2);
});

// An iPhone's text size setting reaches a page only through Apple's text styles; Playwright's WebKit is not an iPhone, so both the phone and its answer are stood in for. The simulator was looked at as well.
for (const [system, root] of [[17, 16], [23, 21.6], [53, 32], [14, 16]] as const) {
  test(`11: an iPhone whose body text is ${system} px gets a root size of ${root} px`, async ({ page }) => {
    await page.addInitScript((px) => {
      const real = CSS.supports.bind(CSS);
      CSS.supports = ((a: string, b?: string) => a === "-webkit-touch-callout" || (b === undefined ? real(a) : real(a, b))) as typeof CSS.supports;
      const computed = window.getComputedStyle.bind(window);
      window.getComputedStyle = (el, pseudo) => (el as HTMLElement).dataset?.textProbe !== undefined ? ({ fontSize: `${px}px` } as CSSStyleDeclaration) : computed(el, pseudo);
    }, system);
    await openAsk(page);
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeCloseTo(root, 0);
  });
}

test("7: on a phone held sideways the two bars leave most of the screen to the answer", async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto("/?example=ex-error-e24");
  await expect(page.getByTestId("answer")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 200));
  await twoFrames(page);
  const taken = await page.evaluate(() => {
    const shown = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
    return { top: shown(".topbar"), box: shown("#composer"), height: innerHeight };
  });
  expect(taken.top, "the top bar has gone with the page").toBe(0);
  expect(taken.box, "the question box is one line").toBeLessThanOrEqual(0.22 * taken.height);
});

// An iPhone's larger text raises the root size only (the em breakpoints stay where they were), so the narrow rules are counted in rem.
test("11: at twice the text size on a phone, quotes keep their width, the top bar goes with the page, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?example=ex-error-e24");
  await expect(page.getByTestId("answer")).toBeVisible();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; window.dispatchEvent(new Event("resize")); });
  await twoFrames(page);
  const at = await page.evaluate(() => {
    const w = (s: string) => document.querySelector(s)!.getBoundingClientRect().width;
    return { share: w(".source-quote") / w(".slip"), bar: getComputedStyle(document.querySelector(".topbar")!).position, over: document.documentElement.scrollWidth - innerWidth };
  });
  expect(at.share).toBeGreaterThan(0.7);
  expect(at.bar).toBe("static");
  expect(at.over).toBeLessThanOrEqual(0);
});

test("5: a danger reply is marked Safety first, whether or not it reached anyone", async ({ page }) => {
  for (const name of ["danger", "danger-not-passed"]) {
    const p = await page.context().newPage();
    await STATES.find((s) => s.name === name)!.go(p);
    await expect(p.getByTestId("answer-status"), name).toHaveText("Safety first");
    await p.close();
  }
});

for (const way of ["Back in the browser", "Escape or Back on the page"] as const) {
  test(`6: closing a source page puts the keyboard reader back on the link they pressed (${way})`, async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const link = page.getByTestId("source-link").first();
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("page-back")).toBeVisible();
    if (way === "Back in the browser") await page.goBack(); else await page.getByTestId("page-back").click();
    await expect(page.locator("#pageview")).toBeHidden();
    await twoFrames(page);
    await expect(link).toBeFocused();
  });
}

test("10: opening the menu by keyboard puts the focus on its first entry", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsk(page);
  await page.locator("#menu-button").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#sidebar .nav-item").first()).toBeFocused({ timeout: 1000 });
});

test("22: the hand-over example says that its words are fixed", async ({ page }) => {
  await openAsk(page);
  await tapExample(page, "Talk to a person");
  await expect(page.getByTestId("saved-note")).toHaveText("This reply is fixed text; the AI model is not asked.");
});

const told = (page: Page) => page.getByTestId("announce").locator("p").allTextContents();
test("9: a screen reader is told each point once as it arrives, then only that the answer is complete", async ({ page }) => {
  const s = await arriving(page, 2);
  expect(await told(page)).toEqual(LONG.slice(0, 2).map((p) => p.text));
  await s.send(wholeAnswer(LONG.slice(0, 3)));
  await expect(page.getByTestId("answer")).toBeVisible();
  const sources = await page.getByTestId("source").count();
  expect(await told(page)).toEqual([...LONG.slice(0, 3).map((p) => p.text), `Answer complete: 3 points, ${sources} sources.`]);
  expect(await page.getByTestId("answer").evaluate((a) => !!a.closest("[aria-live]:not([aria-live=off]), [role=log]")), "the answer is not read a second time").toBe(false);
});

const cite = (doc_id: number, page: number, quote: string) => ({ chunk_id: "C", doc_id, page, quote, verified: true });
const answered = (page: Page, parts: object[]) => page.route("**/api/ask", (r) => r.fulfill({ json: { request_id: "r", status: "answered", parts, nearest: [], dropped: 0, model: "anthropic:claude-sonnet-5-6", live_left: 4 } }));
const askWith = async (page: Page, parts: object[]) => { await answered(page, parts); await openAsk(page); await type(page, "What do I pay?"); await expect(page.getByTestId("answer")).toBeVisible(); };

test("13: sources are listed in the order of their numbers, and one line of a page has one number", async ({ page }) => {
  await askWith(page, [
    { text: "A.", citations: [cite(5, 1, "How much is a standard call-out? $89.")] },
    { text: "B.", citations: [cite(6, 1, "Booking windows")] },
    { text: "C.", citations: [cite(5, 1, "standard call-out? $89"), cite(5, 1, "Evening call-out")] },
    { text: "D.", citations: [cite(6, 1, "booking  windows.")] },
  ]);
  expect(await page.locator(".source-n").allTextContents()).toEqual(["1", "2", "3"]);
  expect(await page.locator(".answer-text .point").evaluateAll((ps) => ps.map((p) => [...p.querySelectorAll(".cite-mark")].map((m) => m.textContent).join()))).toEqual(["1", "2", "1,3", "2"]);
});

test("14: a table shown as lines of text names the column before each value", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/documents/2/1");
  const cell = page.getByTestId("page-text").locator("td").first();
  await expect(cell).toBeVisible();
  const at = await cell.evaluate((td) => ({ before: getComputedStyle(td, "::before").content, name: td.closest("table")!.querySelector("th")!.textContent }));
  expect(at.before).toContain(at.name!);
});

test("15: on a phone the sources come when the answer is complete, or when one is asked for", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await arriving(page, 3);
  await expect(page.locator(".sources")).toBeHidden();
  await expect(page.getByTestId("step-text")).toContainText("Sources come when it is complete.");
  await s.send(wholeAnswer(LONG.slice(0, 3)));
  await expect(page.locator(".sources")).toBeVisible();
});
test("15: a source number pressed while the answer is arriving shows its source, and a wide screen has them all along", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await arriving(page, 3);
  await page.locator(".cite-mark").first().click();
  await expect(page.locator(".sources")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = await arriving(page, 3);
  await expect(page.locator(".sources")).toBeVisible();
  await expect(page.locator(".step-sources")).toBeHidden();
  await s.lose();
});

test("16: on a phone the sources are reached by keyboard before Talk to a person, as they stand", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsk(page);
  await tapExample(page, "Answered with a source");
  expect(await page.getByTestId("answer").evaluate((a) => !!(a.querySelector(".sources")!.compareDocumentPosition(a.querySelector(".handoff-aside")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});

test("17: at the daily limit with a danger word, the focus goes to the safety box", async ({ page }) => {
  const safety = { text: "Leave the house and call the emergency number.", source: "Safety leaflet" };
  await page.route("**/api/ask", (r) => r.fulfill({ status: 429, json: { message: "That is today's limit.", back_at: new Date(Date.now() + 36e5).toISOString(), safety } }));
  await openAsk(page);
  await type(page, "I smell gas");
  await expect(page.getByTestId("safety")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid ?? document.activeElement!.tagName)).toBe("safety");
});

test("18: a sum stays on one line, and no point ends on a word alone", async ({ page, browserName }) => {
  await askWith(page, [{ text: "If you cancel less than three hours before, you pay half of the evening price, that is 50% of $119 = $59.50.", sums: ["50% of $119 = $59.50"], citations: [cite(6, 1, "Booking windows")] }]);
  for (let width = 320; width <= 1024; width += 16) {
    await page.setViewportSize({ width, height: 800 });
    const lines = await page.locator(".sum").evaluateAll((all) => all.map((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }));
    expect(lines, `at ${width}, ${browserName}`).toEqual([1, 1]);
  }
});

test("21: on a tablet the pass marks are a table for one model too", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1000 });
  await page.goto("/report");
  await expect(page.getByTestId("marks-table")).toBeVisible();
  expect(await page.getByTestId("mark-row").first().evaluate((r) => getComputedStyle(r).display)).toBe("table-row");
});

test("23: the browser tab names the document and page that are open", async ({ page }) => {
  await page.goto("/documents/2/1");
  await expect(page).toHaveTitle(/warranty.*, page 1 - /i);
});

test("24: in the inbox the dates stand in one column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inbox");
  await expect(page.getByTestId("inbox-card").first()).toBeVisible();
  const lefts = await page.locator(".inbox-card time").evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().left)));
  expect(lefts.length).toBeGreaterThan(1);
  expect(new Set(lefts).size).toBe(1);
});

for (const [width, height] of [[1280, 720], [1024, 700], [960, 800]] as const) {
  test(`one more: Ask this live is in sight without a scroll on a laptop of ${width} by ${height}, whatever the answer's length`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const live = await page.getByTestId("ask-live").boundingBox(), bar = await page.locator("#composer").boundingBox();
    expect(live!.y).toBeGreaterThanOrEqual(0);
    expect(live!.y + live!.height).toBeLessThanOrEqual(bar!.y);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.getByTestId("ask-live").evaluate((b) => !!b.closest(".saved-line"))).toBe(true);
  });
}

test("one more: the button is in sight under a long reply without sources too", async ({ page, isMobile }) => {
  test.skip(isMobile, "laptop layout");
  await page.setViewportSize({ width: 1280, height: 720 });
  await openAsk(page);
  await tapExample(page, "Not found in the documents", 1);
  const live = (await page.getByTestId("ask-live").boundingBox())!, bar = (await page.locator("#composer").boundingBox())!;
  const badge = (await page.locator(".asked-row .badge").boundingBox())!;
  expect(live.y + live.height).toBeLessThanOrEqual(bar.y);
  expect(live.x - (badge.x + badge.width), "it stands by the question, not at the far side of an empty page").toBeLessThanOrEqual(400);
});

test("1: where only the start of a quote is on its page, the page says so", async ({ page }) => {
  await page.goto(`/documents/6/1?hl=${encodeURIComponent("This policy explains how booking works, and nothing like this is printed anywhere")}`);
  await expect(page.getByTestId("page-text").locator("mark").first()).toBeVisible();
  await expect(page.getByTestId("partly-marked")).toBeVisible();
});

test("and more: a nearest page whose title takes two lines keeps the same room above and below as one that takes one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await STATES.find((s) => s.name === "not-found-live")!.go(page);
  const room = await page.locator(".nearest li a").evaluateAll((links) => links.map((a) => {
    const r = document.createRange(); r.selectNodeContents(a);
    const box = a.getBoundingClientRect(), words = r.getBoundingClientRect();
    return { lines: Math.round(words.height / 24), above: words.top - box.top, below: box.bottom - words.bottom };
  }));
  expect(room.some((r) => r.lines > 1), "the state holds a title of two lines").toBe(true);
  for (const r of room) { expect(r.above).toBeGreaterThanOrEqual(8); expect(r.below).toBeGreaterThanOrEqual(8); }
});
