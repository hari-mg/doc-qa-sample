// Draws the PNG icons from public/icon.svg: the browser tab (96), an iPhone's home screen (180) and an Android phone's (192, 512).
//   PLAYWRIGHT_BROWSERS_PATH=0 node scripts/make-icons.ts
// A phone rounds the corners itself, so its icons fill the square, with the letter inside the part every phone shows (the middle 80%).
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("public/icon.svg", "utf8").trim();
const square = svg.replace('rx="7" ', "");
const letter = /<path[^>]*\/>/.exec(svg)![0];
const phone = square.replace(letter, `<g transform="translate(16 16) scale(0.82) translate(-16.3 -16)">${letter}</g>`);
const browser = await chromium.launch();
for (const [file, size, picture] of [["icon-96.png", 96, svg], ["apple-touch-icon.png", 180, phone], ["icon-192.png", 192, phone], ["icon-512.png", 512, phone]] as const) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${picture}`);
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
  await page.close();
}
await browser.close();
