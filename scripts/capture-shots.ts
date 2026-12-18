// Usage: PLAYWRIGHT_BROWSERS_PATH=0 node scripts/capture-shots.ts   (needs `npm run e2e:server` running on :8788; BASE_URL overrides)
// Writes the 15 proof images the features file points at (docs/shots/*.png, SPEC 14, D-59), then prints one line each.
// Screens are captured from the running demo; the limit and standby states use the same forced responses the browser tests use, and say so in the caption below the image on the case study page.
// Features that are not screens (delivery to a webhook, indexing, the harness mapping, the model interface, the daily check) are real output of this repo's code (scripts/shots-text.ts), drawn as text.
import { chromium, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8788";
const OUT = "docs/shots";
const TEXT = "docs/shots-text";
mkdirSync(OUT, { recursive: true });
execFileSync("node", ["scripts/shots-text.ts", TEXT], { stdio: "inherit" });

const browser = await chromium.launch();
const done: string[] = [];
// Each screen picture is taken twice, in the light and the dark theme (the dark one ends in -dark.png), and cropped to what it proves: the answer card, the page panel, the top of a screen.
// The case study shows the one that matches the visitor's theme; a full 1440 px screen shrunk to the page's width was unreadable.
for (const scheme of ["light", "dark"] as const) {
  const sfx = scheme === "dark" ? "-dark" : "";
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: scheme });
  const page = await ctx.newPage();
  const shot = async (name: string, target?: ReturnType<Page["locator"]>) => { await (target ?? page).screenshot({ path: `${OUT}/${name}${sfx}.png` }); done.push(name + sfx); };
  /** The top of the content column: a screenshot of the first `height` px of main, so a long screen does not shrink to nothing. */
  const topOf = async (name: string, height: number, sel = "main") => { const b = (await page.locator(sel).boundingBox())!, m = (await page.locator("main .wrap").first().boundingBox())!; /* the content column, not the full window: a 1440 px picture shrunk to the case study column cannot be read */ await page.screenshot({ path: `${OUT}/${name}${sfx}.png`, clip: { x: m.x, y: Math.max(0, b.y), width: m.width, height: Math.min(height, 900 - Math.max(0, b.y)) } }); done.push(name + sfx); };
  const example = (group: string) => page.locator(`[data-testid=example][data-group="${group}"]`).first();
  const fresh = async (path = "/") => { await page.goto(BASE + path); await page.evaluate(() => localStorage.clear()); await page.goto(BASE + path); };

  await fresh();
  await example("Answered with a source").click();
  await page.getByTestId("answer").waitFor();
  // The pinned question box is sticky; a tall answer (the saved warranty example has six sources) would be cut through by it in an element picture, so it is set into the page flow for these two pictures only.
  await page.addStyleTag({ content: "#composer { position: static !important; }" });
  await shot("citations", page.getByTestId("answer"));
  await shot("verified", page.locator(".sources"));
  await fresh();
  await example("Not in the documents").click();
  await page.getByTestId("not-in-docs").waitFor();
  await shot("not-in-documents", page.getByTestId("answer"));
  await fresh();
  await example("Talk to a person").click();
  await page.getByTestId("handoff-card").waitFor();
  await shot("handoff", page.getByTestId("answer"));
  await fresh();
  await example("Answered with a source").click();
  await page.getByTestId("source-link").first().click();
  await page.getByTestId("page-text").locator("mark").first().waitFor();
  await page.waitForTimeout(400);
  await shot("page-view", page.getByTestId("page-view"));
  await page.goto(BASE + "/report");
  await page.getByTestId("marks-table").waitFor();
  await topOf("test-report", 780);
  // A forced response, as in the browser tests: the daily allowance used up
  await fresh();
  await page.route("**/api/ask", (r) => r.fulfill({ status: 429, json: { error: "limit", message: "You've used today's 5 live questions. They reset in 5 h (00:00 UTC). The examples still work." } }));
  await page.getByTestId("question-input").fill("What is the call-out fee?");
  await page.getByTestId("ask-button").click();
  await page.getByTestId("limit-message").waitFor();
  await topOf("limits", 700, ".content");
  await page.unroute("**/api/ask");
  await page.route("**/api/status", (r) => r.fulfill({ json: { state: "standby", standby_since: "2026-12-12T03:00:00.000Z", live_left: 5 } }));
  await page.goto(BASE + "/");
  await page.getByTestId("standby-banner").waitFor();
  await topOf("standby", 700, ".standby-banner");
  await page.unroute("**/api/status");
  // The privacy features are shown where they are explained and used: the Staff inbox (own cards only, 30 days) with its own hand-off card in it
  await fresh();
  await example("Talk to a person").click();
  await page.getByTestId("handoff-card").waitFor();
  await page.goto(BASE + "/inbox");
  await page.getByTestId("inbox-card").first().waitFor();
  await topOf("privacy", 760);

  // Phone: Ask with a saved answer, 390 wide, with the Menu button on show
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
  const p2 = await phone.newPage();
  await p2.goto(BASE + "/"); await p2.evaluate(() => localStorage.clear()); await p2.goto(BASE + "/");
  await p2.locator('[data-testid=example][data-group="Answered with a source"]').first().click();
  await p2.getByTestId("answer").waitFor();
  await p2.screenshot({ path: `${OUT}/phone${sfx}.png` }); done.push("phone" + sfx);
  await phone.close();
  await ctx.close();
}

// The non-screen features: real output of this repo's code, drawn as text
const textCtx = await browser.newContext({ viewport: { width: 1000, height: 400 }, deviceScaleFactor: 1 });
const textPage = await textCtx.newPage();
await textPage.setViewportSize({ width: 1000, height: 400 });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
for (const [name, file] of [["webhook-receiver", "webhook-receiver"], ["ingest", "ingest"], ["harness-config", "harness-config"], ["model-interface", "model-interface"], ["daily-check", "daily-check"]] as const) {
  const text = readFileSync(`${TEXT}/${file}.txt`, "utf8");
  await textPage.setContent(`<body style="margin:0;background:#1F1B16"><pre style="margin:0;padding:22px 26px;color:#FFF1B0;font:14px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word;width:948px">${esc(text)}</pre></body>`);
  await textPage.locator("pre").screenshot({ path: `${OUT}/${name}.png` }); done.push(name);
}
await browser.close();
console.log(`${done.length} images: ${done.join(", ")}`);
console.log(`files in ${OUT}: ${readdirSync(OUT).length}`);
