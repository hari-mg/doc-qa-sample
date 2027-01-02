import { expect, test as base, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

export const SCREENS = [
  { name: "Ask", path: "/" },
  { name: "Documents", path: "/documents" },
  { name: "Test report", path: "/report" },
  { name: "Staff inbox (demo)", path: "/inbox" },
  { name: "How it works", path: "/how-it-works" },
] as const;
export const WIDTHS = [390, 768, 1024, 1280, 1440, 1920] as const;
export const THEMES = ["light", "dark"] as const;

export async function openAsk(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("#q:visible, .composer.resting #live-left"), "the question box, or the message that takes its place at rest").toBeVisible();
}
/** Opens the page and waits until its opening requests are over. It asks for the status twice, the second time once the examples have come: a status that the test changes right after opening could reach that one (on a busy computer it did), and the box was off before anything was typed. */
export async function openAskSettled(page: Page): Promise<void> { await openAsk(page); await page.waitForLoadState("networkidle"); }
/** Examples fold away once an answer is showing (so the pinned question box never cuts through them); a visitor opens them again with one tap. */
export async function openExamples(page: Page): Promise<void> {
  const box = page.locator("details.examples");
  if (!(await box.evaluate((el) => (el as HTMLDetailsElement).open))) await box.locator("summary").click();
}
/** Text that the pinned question box cuts through at rest: a text element with one edge above the box's top edge and the other below it. */
export async function slicedByQuestionBox(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const composer = document.querySelector<HTMLElement>("#composer");
    if (!composer || getComputedStyle(composer).position !== "sticky") return [];
    const edge = composer.getBoundingClientRect().top;
    if (edge >= window.innerHeight) return [];
    // A tall answer simply continues under the box, as in any chat: that is allowed only once an answer shows and the box has a fade above it that shows the text goes on. The empty screen (examples, notes) must never be cut.
    const fade = parseFloat(getComputedStyle(composer, "::before").height) >= 16;
    const hasAnswer = !!document.querySelector("[data-testid=answer]");
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main *")) {
      if (fade && hasAnswer) continue;
      if (composer.contains(el) || !el.offsetParent || !el.checkVisibility()) continue; // checkVisibility: text inside a closed <details> still has a box
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < edge - 1 && r.bottom > edge + 1) out.push(`${el.tagName.toLowerCase()}: ${(el.textContent ?? "").trim().slice(0, 50)}`);
    }
    return out;
  });
}
/** Taps the first example in a group and waits for its saved answer. */
export async function tapExample(page: Page, group: "Answered with a source" | "Not found in the documents" | "Talk to a person", nth = 0): Promise<void> {
  await openExamples(page);
  await page.locator(`[data-testid=example][data-group="${group}"]`).nth(nth).click();
  await expect(page.getByTestId("answer")).toBeVisible();
}
/** On a phone the sidebar (nav, theme switch, status line, byline) is a drawer behind the Menu button; on a laptop it is always there. */
export async function openSidebar(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) await page.getByRole("button", { name: /menu/i }).click();
}
/** On a phone the 40 questions of the Test report open on a tap; on a wider screen they are there. */
export async function openQuestions(page: Page): Promise<void> {
  await expect(page.getByTestId("result-row").first()).toBeAttached();
  const show = page.getByRole("button", { name: /^Show all \d+ questions$/ });
  if (await show.isVisible()) await show.click();
  await expect(page.getByTestId("result-row").first()).toBeVisible();
}
export async function axeViolations(page: Page): Promise<string[]> {
  // A button that lands under the resting pointer changes colour for 150 ms: measured half-way it fails, and nobody reads it in that time (2026-12-30).
  // Twice, with more than one such change between: on a busy computer one began after the first look (2026-12-31).
  for (const wait of [200, 0]) {
    await page.evaluate(() => { for (const x of document.getAnimations()) if (x.effect?.getComputedTiming().iterations !== Infinity) x.finish(); });
    await page.waitForTimeout(wait);
  }
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`);
}
/** The case study lives on the site (agreed with the site's own build, 2026-12-16): the strip points there, and the demo's old address for it forwards there. */
export const SITE_CASE_STUDY = "https://hariharanmohan.com/samples/doc-qa/";
export const CONTACT = { email: /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, phone: /\b\d{3}[-. ]\d{3,4}[-. ]\d{4}\b|\(\d{3}\)\s?\d{3}/, link: /^(mailto|tel):/i };

/**
 * Every spec uses this `test`. Before each test it checks that the screens exist (`app-root`); if not, the test fails with
 * "the screens are not built yet", the only message `scripts/status.ts` counts as not built for browser tests. Any other failure,
 * before or after the build, is a wrong reason and must be looked at.
 */
export const test = base.extend<{ built: void }>({
  // Every test is a visitor of its own (the demo counts visitors by address), so the whole suite never adds up to one visitor's daily limit.
  // Only a local server believes this header: on the live site Cloudflare writes it itself.
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use, info) => {
    let n = info.retry; for (const c of info.testId) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
    await use({ ...extraHTTPHeaders, "cf-connecting-ip": `10.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}` });
  },
  built: [async ({ page }, use) => {
    await page.goto("/");
    if ((await page.getByTestId("app-root").count()) === 0) throw new Error("the screens are not built yet");
    await use();
  }, { auto: true }],
});

/** The Test report reads the published runs from /results. The stand-in development run is no longer published (the release runs replaced it), so the tests that need a run with no real model serve it from test/fixtures/results. */
export async function useStandInRun(page: Page): Promise<void> {
  const dir = "test/fixtures/results";
  const index = JSON.parse(readFileSync(`${dir}/index.json`, "utf8")) as { id: string }[];
  const run = readFileSync(`${dir}/standin-run.json`, "utf8");
  await page.route("**/results/index.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(index) }));
  await page.route(`**/results/${index[0]!.id}.json`, (r) => r.fulfill({ contentType: "application/json", body: run }));
}

/** The last release run that had the free model's run beside it: the same version, the same questions (December 2026). */
export async function openPair(page: Page): Promise<void> {
  const index = (await (await page.request.get("/results/index.json")).json()) as { id: string; model: string }[];
  await page.goto(`/report/${index.find((r) => r.model === "claude-code:sonnet")!.id}`);
}

/** The design tests look at how a version-replaced slip, a table-row quote and the stapled slips are drawn. The saved examples now come from the release run, whose content can change, so those tests serve the earlier hand-written answers (test/fixtures/design-example.json) that have those shapes. */
export async function useDesignExamples(page: Page): Promise<void> {
  const body = readFileSync("test/fixtures/design-example.json", "utf8");
  await page.route("**/api/examples", (r) => r.fulfill({ contentType: "application/json", body }));
}

/** A reply that comes in pieces, as the server sends it (one JSON object on each line): the test says when each piece arrives. Call before the page opens. */
export async function streamAnswers(page: Page): Promise<{ send: (...events: object[]) => Promise<void>; lose: () => Promise<void> }> {
  await page.addInitScript(() => {
    const w = window as unknown as { piece?: ReadableStreamDefaultController<Uint8Array> }, real = window.fetch.bind(window);
    window.fetch = (url, init) => String(url) !== "/api/ask" ? real(url, init) : Promise.resolve(new Response(new ReadableStream<Uint8Array>({ start(c) { w.piece = c; } }), { headers: { "content-type": "application/x-ndjson" } }));
  });
  await page.reload();
  const run = (what: string) => page.evaluate((x) => { const c = (window as unknown as { piece: ReadableStreamDefaultController<Uint8Array> }).piece; if (x === "") c.error(new Error("lost")); else { c.enqueue(new TextEncoder().encode(x)); if (x.includes('"event":"end"')) c.close(); } }, what);
  return { send: async (...events) => { for (const e of events) await run(`${JSON.stringify(e)}\n`); }, lose: () => run("") };
}
/** Three points, as the server checks them one by one; the second holds a sum. */
export const POINTS = [
  { text: "An evening call-out costs $119.", citations: [{ chunk_id: "C1", doc_id: 5, page: 1, quote: "Evening call-out (Monday to Thursday, 6 pm to 9 pm)", verified: true }] },
  { text: "If you cancel 3 hours before, you pay half of it: $59.50.", sums: ["50% of $119 = $59.50"], citations: [{ chunk_id: "C2", doc_id: 6, page: 1, quote: "Booking windows", verified: true }] },
  { text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C3", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] },
];
export const wholeAnswer = (parts: object[], more: object = {}) => ({ event: "end", http: 200, body: { request_id: "r1", status: "answered", parts, dropped: 0, model: "anthropic:claude-sonnet-5-6", live_left: 4, ...more } });
