// Usage: PLAYWRIGHT_BROWSERS_PATH=0 node scripts/capture-shots.ts   (needs `npm run e2e:server` running on :8788; BASE_URL overrides)
// Writes the pictures the features file points at, the two made for the site (hero and home), and docs/shots/shots.json, which says what each one shows.
// Screens are captured from the running demo, light and dark, two dots to a pixel. The limit and standby states use the same forced responses the browser tests use.
// Every picture is framed on what it proves with an even margin, and the script stops if a line of text would be cut at an edge.
// Features that are not screens (delivery to a webhook, indexing, the harness mapping, the model interface, the daily check) are real output of this repo's code (scripts/shots-text.ts), drawn as text.
import { chromium, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8788";
const OUT = "docs/shots";
const TEXT = "docs/shots-text";
const MARGIN = 28;
mkdirSync(OUT, { recursive: true });
execFileSync("node", ["scripts/shots-text.ts", TEXT], { stdio: "inherit" });

type Box = { x: number; y: number; width: number; height: number };
const browser = await chromium.launch();
const problems: string[] = [];
const done: string[] = [];

/** For each of the given strips of a picture: does nothing change across it? (A strip that cuts letters does; one through empty space or along a border does not.) */
async function calm(reader: Page, png: Buffer, strips: { box: Box; along: "rows" | "columns" }[]): Promise<boolean[]> {
  return reader.evaluate(async ({ data, strips }) => {
    const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0);
    return strips.map(({ box, along }) => {
      const x = Math.max(0, Math.round(box.x)), y = Math.max(0, Math.round(box.y)), w = Math.min(img.width - x, Math.round(box.width)), h = Math.min(img.height - y, Math.round(box.height));
      const d = g.getImageData(x, y, w, h).data;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = 4 * (j * w + i), b = along === "rows" ? 4 * i : 4 * (j * w);
        if (Math.abs(d[a]! - d[b]!) + Math.abs(d[a + 1]! - d[b + 1]!) + Math.abs(d[a + 2]! - d[b + 2]!) > 60) return false;
      }
      return true;
    });
  }, { data: png.toString("base64"), strips });
}
const readerPage = async (b: Browser) => (await b.newContext()).newPage();

async function save(reader: Page, name: string, png: Buffer) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  const edges = await calm(reader, png, [
    { box: { x: 0, y: 0, width: w, height: 4 }, along: "rows" }, { box: { x: 0, y: h - 4, width: w, height: 4 }, along: "rows" },
    { box: { x: 0, y: 0, width: 4, height: h }, along: "columns" }, { box: { x: w - 4, y: 0, width: 4, height: h }, along: "columns" },
  ]);
  ["top", "bottom", "left", "right"].forEach((side, i) => { if (!edges[i]) problems.push(`${name}: something is cut at the ${side} edge`); });
  writeFileSync(`${OUT}/${name}.png`, png); done.push(`${name} ${w}x${h}`);
}

async function screens(scheme: "light" | "dark") {
  const sfx = scheme === "dark" ? "-dark" : "";
  const reader = await readerPage(browser);
  const open = async (options: BrowserContextOptions) => { const page = await (await browser.newContext({ deviceScaleFactor: 2, colorScheme: scheme, bypassCSP: true, timezoneId: "Asia/Singapore", ...options })).newPage(); page.setDefaultTimeout(8000); return page; };
  const example = (page: Page, group: string, n = 0) => page.locator(`[data-testid=example][data-group="${group}"]`).nth(n);
  const still = async (page: Page) => { await page.mouse.move(1, 1); await page.evaluate(async () => { (document.activeElement as HTMLElement | null)?.blur(); await document.fonts.ready; }); await page.waitForTimeout(350); };
  /** Hides what is not part of the picture (the pinned box, the page's foot and what follows the answer), so nothing lies over it. */
  const only = (page: Page, hide: string) => page.addStyleTag({ content: `${hide} { display: none !important; } main { padding-top: 24px; }` });
  /** The box around everything the picture is about, with an even margin. */
  const around = async (page: Page, name: string, selectors: string[]) => {
    await still(page);
    const boxes: Box[] = [];
    for (const s of selectors) for (const el of await page.locator(s).all()) if (await el.isVisible()) boxes.push((await el.boundingBox())!);
    const x = Math.min(...boxes.map((b) => b.x)) - MARGIN, y = Math.min(...boxes.map((b) => b.y)) - MARGIN;
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + MARGIN, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + MARGIN;
    await save(reader, name + sfx, await page.screenshot({ clip: { x: Math.max(0, x), y: Math.max(0, y), width: right - Math.max(0, x), height: bottom - Math.max(0, y) } }));
  };
  const CHROME = ".sample-banner, .topbar, #nav, #composer, .examples, .composer-notes, .site-foot";

  const answers = async () => {
    const page = await open({ viewport: { width: 1060, height: 1600 } }); // the whole answer with every source, clearly taller than wide (test/unit/shots.test.ts)
    await page.goto(BASE); await example(page, "Answered with a source").click(); await page.getByTestId("answer").waitFor();
    await only(page, `${CHROME}, .handoff-aside, .saved-line`);
    await around(page, "citations", [".asked", ".answer-text", ".sources"]);
    // One column, clearly taller than wide; the second quote is the chosen one.
    await page.setViewportSize({ width: 740, height: 1600 });
    await page.getByTestId("cite-mark").nth(1).click(); await page.evaluate(() => scrollTo(0, 0));
    await around(page, "verified", [".sources"]);
    for (const [name, group, wait] of [["not-in-documents", "Not found in the documents", "not-in-docs"], ["handoff", "Talk to a person", "handoff-card"]] as const) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(BASE); await (wait === "not-in-docs" ? page.locator(`[data-testid=example][data-group="${group}"]`).nth(1) : example(page, group)).click(); await page.getByTestId(wait).waitFor(); // the second one has pages near it
      await only(page, `${CHROME}, .saved-line`);
      await around(page, name, [".asked", ".badge", ".ask-live", `[data-testid=${wait}]`, "[data-testid=foot-safety]"]);
    }
    await page.goto(`${BASE}/inbox`); await page.getByTestId("inbox-card").first().waitFor();
    await only(page, CHROME);
    await around(page, "privacy", ["main h1", "[data-testid=help]", ".inbox"]);
    await page.context().close();
  };
  const sourcePage = async () => {
    // The panel alone, without the line that parts it from the screen behind, ending between two lines of the printed page.
    const page = await open({ viewport: { width: 1440, height: 1100 } });
    await page.goto(BASE); await example(page, "Answered with a source").click(); await page.getByTestId("source-link").first().click();
    await page.getByTestId("page-hit").first().waitFor(); await only(page, ".pv-nav"); await still(page);
    const panel = (await page.getByTestId("page-view").boundingBox())!;
    const full = await page.screenshot();
    const from = Math.round(panel.y + panel.width * 1.2), tries = Array.from({ length: 30 }, (_, i) => from - i);
    const free = await calm(reader, full, tries.map((y) => ({ box: { x: 2 * (panel.x + 4), y: 2 * y - 14, width: 2 * (panel.width - 4), height: 14 }, along: "rows" as const })));
    const end = tries[free.indexOf(true)];
    if (!end) throw new Error("page-view: no gap between lines to end the picture at");
    await save(reader, "page-view" + sfx, await page.screenshot({ clip: { x: panel.x + 4, y: panel.y, width: panel.width - 4, height: end - panel.y } }));
    await page.context().close();
  };
  const report = async () => {
    const page = await open({ viewport: { width: 1440, height: 1200 } });
    await page.goto(`${BASE}/report`); await page.getByTestId("marks-table").waitFor();
    await only(page, `${CHROME}, .about, [data-testid=help]`); // without the introduction it fits the site's shapes
    await around(page, "test-report", ["main h1", "[data-testid=older-run]", "[data-testid=report-summary]", "[data-testid=marks-table]", "[data-testid=table-note]"]);
    await page.context().close();
  };
  const forced = async () => {
    // Forced responses, as in the browser tests: the day's allowance used up, then the main model switched off
    const page = await open({ viewport: { width: 1200, height: 1000 }, serviceWorkers: "block" });
    await page.clock.setFixedTime(new Date("2026-12-30T04:00:00Z")); // so "tomorrow" stays true on any day the pictures are taken
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "ok", standby_since: null, live_left: 0, back_at: "2026-12-31T00:00:00.000Z" } }));
    await page.goto(BASE); await page.locator(".composer.resting").waitFor(); await page.getByTestId("example").first().waitFor();
    await only(page, ".sample-banner, .topbar, #nav, .composer-notes, .site-foot"); await page.addStyleTag({ content: "main { padding-top: 0 !important; } .app, .app > *, .workspace { border-top: 0 !important; }" });
    await around(page, "limits", [".band", ".examples"]);
    await page.unroute("**/api/status");
    await page.route("**/api/status", (r) => r.fulfill({ json: { state: "standby", standby_since: "2026-12-12T03:00:00.000Z", live_left: 5 } }));
    await page.goto(BASE); await page.getByTestId("standby-banner").waitFor(); await still(page);
    const top = (await page.getByTestId("standby-banner").boundingBox())!, band = (await page.locator(".band").boundingBox())!;
    await save(reader, "standby" + sfx, await page.screenshot({ clip: { x: 0, y: top.y, width: 1200, height: band.y + band.height - top.y } }));
    await page.context().close();
  };
  /** The tallest window, in the range given, whose pinned bar does not lie over any part of a line of the answer. */
  const fitHeight = async (page: Page, from: number, to: number) => {
    for (let h = from; h >= to; h -= 4) {
      await page.setViewportSize({ width: page.viewportSize()!.width, height: h });
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(60);
      const whole = await page.evaluate(() => {
        const bar = document.querySelector("#composer")!.getBoundingClientRect().top, range = document.createRange();
        const words = document.createTreeWalker(document.querySelector("#conversation")!, NodeFilter.SHOW_TEXT);
        while (words.nextNode()) { range.selectNodeContents(words.currentNode); for (const r of range.getClientRects()) if (r.top < bar && r.bottom > bar - 8) return false; }
        return true;
      });
      if (whole) return;
    }
    throw new Error("no window height leaves every line whole above the question bar");
  };
  const phone = async () => {
    const page = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.goto(BASE); await example(page, "Answered with a source").click(); await page.getByTestId("answer").waitFor(); await still(page);
    await fitHeight(page, 804, 700);
    await save(reader, "phone" + sfx, await page.screenshot());
    await page.context().close();
  };
  const hero = async () => {
    // The whole screen: a question, its answer, and the printed page the first source opens, with the quote marked.
    const page = await open({ viewport: { width: 1440, height: 880 } });
    await page.goto(BASE); await example(page, "Answered with a source").click(); await page.getByTestId("source-link").first().click();
    await page.getByTestId("page-hit").first().waitFor(); await still(page);
    const panel = (await page.getByTestId("page-view").boundingBox())!;
    const scroller = page.locator(".pv-scroll");
    // A window height, and at most a small scroll, at which the printed page ends between two lines; a longer scroll would push "Enlarge the page" against the line above it.
    let fits = false;
    for (let top = 868; top >= 780 && !fits; top = page.viewportSize()!.height - 4) {
      await fitHeight(page, top, 780);
      for (let y = 0; y <= 10 && !fits; y += 2) {
        await scroller.evaluate((el, to) => { el.scrollTop = to; }, y); await page.waitForTimeout(40);
        const foot = (await page.locator(".pv-nav").boundingBox())!;
        fits = (await calm(reader, await page.screenshot(), [{ box: { x: 2 * (panel.x + 4), y: 2 * foot.y - 10, width: 2 * (panel.width - 6), height: 10 }, along: "rows" }]))[0]!;
      }
    }
    if (!fits) throw new Error("hero: the printed page is cut through a line above the page buttons");
    await save(reader, "hero" + sfx, await page.screenshot());
    await page.context().close();
  };
  const home = async () => {
    // The key moment, 16:10 and readable at about 570 px wide: one question, its answer, and the quote behind it. Only what surrounds the answer is taken away.
    const page = await open({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2.2 });
    await page.goto(BASE); await example(page, "Answered with a source", 1).click(); await page.getByTestId("source").first().waitFor(); await page.getByTestId("cite-mark").first().click();
    await only(page, `${CHROME}, .handoff-aside, .saved-line, .sources h2`);
    await page.addStyleTag({ content: `main { padding-top: 0 !important; } .ask-body .wrap { padding: 24px 32px !important; } .answer-text { max-width: none !important; }` });
    await page.evaluate(() => scrollTo(0, 0)); await still(page);
    const end = await page.locator(".sources").evaluate((el) => el.getBoundingClientRect().bottom);
    if (end > 450 - 20) problems.push(`home: the sources end at ${Math.round(end)}, too close to the picture's end at 450`);
    await save(reader, "home" + sfx, await page.screenshot());
    await page.context().close();
  };
  await Promise.all([answers(), sourcePage(), report(), forced(), phone(), hero(), home()]);
}

async function texts() {
  const reader = await readerPage(browser);
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 400 }, deviceScaleFactor: 2 })).newPage();
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  for (const name of ["webhook-receiver", "ingest", "harness-config", "model-interface", "daily-check"]) {
    await page.setContent(`<body style="margin:0;background:#1F1B16"><pre style="margin:0;padding:22px 26px;color:#FFF1B0;font:14px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word;width:948px">${esc(readFileSync(`${TEXT}/${name}.txt`, "utf8").trimEnd())}</pre></body>`);
    await save(reader, name, await page.locator("pre").screenshot());
  }
}

/** What each picture shows, for the site and for anyone who cannot see it. A picture changed in the app needs its words read again. */
const ALTS: { name: string; feature?: string; use?: "hero" | "home"; dark: boolean; alt: string }[] = [
  { name: "hero", use: "hero", dark: true, alt: "The demo answering “How long is the warranty on a repair?”: the answer with numbered sources on the left, and on the right page 2 of the printed customer FAQ with the quoted sentence marked." },
  { name: "home", use: "home", dark: true, alt: "A question about dishwasher error E24, a two-paragraph answer with numbered sources, and the two quotes from page 7 of the manual behind it, the first one highlighted." },
  { name: "citations", feature: "page-citations", dark: true, alt: "An answer about repair warranties with a numbered mark after each point, beside the quotes behind them from three documents, each with its page number." },
  { name: "verified", feature: "verified-quotes", dark: true, alt: "The sources of one answer: quotes from the customer FAQ and from both versions of the warranty policy, each with a link to its page; the second quote is highlighted." },
  { name: "not-in-documents", feature: "honest-refusal", dark: true, alt: "Asked for a dishwasher’s energy rating, the demo says that it could not find this in the documents, says what they cover, links the nearest pages with a line from each, and offers a person. A safety line stands below." },
  { name: "handoff", feature: "hand-off", dark: true, alt: "Asked for a person, the demo says it has passed this to the support team and links to the Staff inbox, where the request lands. A safety line stands below." },
  { name: "webhook-receiver", feature: "hand-off-delivery", dark: false, alt: "Text output: a hand-off arriving at a webhook as JSON, with the reason, the conversation and the pages consulted." },
  { name: "ingest", feature: "own-documents", dark: false, alt: "Text output: one command loads a folder of PDFs; run again later, it adds a new price list, replaces a changed file and removes one that was taken out." },
  { name: "page-view", feature: "page-view", dark: true, alt: "The source page panel: page 2 of the customer FAQ as printed, with the quoted sentence marked, and buttons to enlarge the page or open the PDF." },
  { name: "test-report", feature: "test-report", dark: true, alt: "The Test report: three lines that sum it up and say what was missed, then three pass marks, what each needs, and the result of Claude Sonnet 5.6, met or not met." },
  { name: "harness-config", feature: "harness-your-system", dark: false, alt: "Text output: the few lines that point the same test questions at another assistant." },
  { name: "model-interface", feature: "swap-model", dark: false, alt: "Text output: the small code interface that every model goes through, so another model can take its place." },
  { name: "limits", feature: "cost-caps", dark: true, alt: "The question box at rest once a visitor’s live questions for the day are used up: one line says when they are back, and the free examples stay open below it." },
  { name: "standby", feature: "standby-model", dark: true, alt: "The demo with a line across the top saying that it runs on the standby model, and the question box working as usual." },
  { name: "daily-check", feature: "daily-check", dark: false, alt: "Text output: the daily check passing on a good day, and on a bad day failing with the reason, which sends the owner an email." },
  { name: "privacy", feature: "privacy", dark: true, alt: "The Staff inbox: the visitor’s own hand-off, which only this browser can see and which is deleted after 30 days, above three made-up examples." },
  { name: "phone", feature: "accessible-phone", dark: true, alt: "The demo on a phone: the question, the answer with numbered marks, and the question box at the bottom." },
];

await Promise.all([screens("light"), screens("dark"), texts()]);
await browser.close();
writeFileSync(`${OUT}/shots.json`, JSON.stringify({
  _note: "Sample project, made-up data. Written by scripts/capture-shots.ts. One entry per picture; `use` marks the two made for the site, which no feature shows; `dark` is the same picture in the dark theme.",
  shots: ALTS.map(({ name, feature, use, dark, alt }) => ({ file: `${OUT}/${name}.png`, ...(feature ? { feature } : {}), ...(use ? { use } : {}), alt, ...(dark ? { dark: `${OUT}/${name}-dark.png` } : {}) })),
}, null, 2) + "\n");
console.log(`${done.length} pictures:\n${done.sort().join("\n")}`);
if (problems.length) { console.error(`\nPROBLEMS\n${problems.sort().join("\n")}`); process.exit(1); }
