/// <reference lib="dom" />
// Makes public/share.png, the picture a shared link shows (1200 x 630): the product's own words beside a real page with the quoted line marked.
//   npm run e2e:server   (in one terminal)
//   PLAYWRIGHT_BROWSERS_PATH=0 node scripts/make-share-picture.ts [http://127.0.0.1:8788]
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:8788";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2, colorScheme: "light" });
await page.goto(`${base}/documents/2/1?hl=${encodeURIComponent("Labour (our work) 12 months")}`);
await page.getByTestId("page-hit").first().waitFor();
await page.waitForFunction(() => (document.querySelector("[data-testid=page-image]") as HTMLImageElement).complete);
// Only the page itself, with its marks: the list beside it and the buttons above it stay out.
// The picture of the page is drawn a little wider than its frame, so the frame's inside is what is taken.
const frame = (await page.locator(".paper").first().boundingBox())!;
const paper = (await page.screenshot({ clip: { x: frame.x + 4, y: frame.y + 12, width: frame.width - 8, height: 760 } })).toString("base64");
await page.setViewportSize({ width: 1200, height: 630 });
await page.route("**/share-card", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Z; font-weight: 700; src: url(/fonts/zilla-slab-700.woff2); } @font-face { font-family: F; font-weight: 400 700; src: url(/fonts/libre-franklin-normal.woff2); }
* { box-sizing: border-box; margin: 0; } body { width: 1200px; height: 630px; overflow: hidden; background: #FFD43B; color: #1F1B16; font-family: F; position: relative; }
.words { position: absolute; left: 64px; top: 64px; bottom: 60px; width: 600px; display: flex; flex-direction: column; }
.brand { font: 700 34px Z; } .brand b { background: #1F1B16; color: #FFD43B; padding: 0 0 2px 5px; border-radius: 2px 0 0 2px; }
h1 { font: 700 64px/1.08 Z; letter-spacing: -0.01em; margin-top: 62px; } p { max-width: 520px; font-size: 27px; line-height: 1.4; margin-top: 26px; } .foot { margin-top: auto; font-size: 22px; font-weight: 600; }
.sheet { position: absolute; left: 690px; top: 56px; width: 640px; height: 700px; border: 3px solid #1F1B16; border-radius: 12px; overflow: hidden; background: #fff; } .sheet img { width: 100%; display: block; }
</style><div class="words"><div class="brand"><b>Bright</b>nook Q&amp;A</div><h1>Ask 14 documents.<br>Get the exact page.</h1><p>Every quote is checked against its page before you see it.</p><div class="foot">Working sample with made-up data</div></div><div class="sheet"><img src="data:image/png;base64,${paper}"></div>` }));
const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${base}/share-card`);
await page.evaluate(() => document.fonts.ready);
const big = await page.screenshot();
// Taken at twice the size and drawn down to 1200 x 630, so the small print stays clean.
await card.setContent(`<body style="margin:0"><img id="i" width="1200" height="630" src="data:image/png;base64,${big.toString("base64")}">`);
await card.waitForFunction(() => (document.getElementById("i") as HTMLImageElement).complete);
await card.screenshot({ path: "public/share.png" });
await browser.close();
console.log("public/share.png");
