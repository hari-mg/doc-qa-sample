// Usage: node scripts/build-case-study.ts
// Writes docs/case-study.md (for the portfolio pages) and public/fragments/case-study.json ({ html }, the fragment the demo's Case study screen shows; a .html file would be redirected by the asset store),
// both from the same text and from docs/features.json, so a feature named in one is named in the other. Copies docs/shots to public/shots.
// No contact details anywhere (Upwork rule, SPEC 3.3). Numbers come only from things measured and checked into this repo.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { glanceFacts, type RunReport } from "./glance.ts";

type Feature = { id: string; feature: string; benefit: string; in_demo: boolean; not_in_demo?: string; shown?: string };
const features = (JSON.parse(readFileSync("docs/features.json", "utf8")) as { features: Feature[] }).features;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// What each picture really is (audit of batch 3: one caption for all 15 was untrue for the forced states and the text drawings).
const FORCED = new Set(["limits", "standby"]);
const DRAWN = new Set(["webhook-receiver", "ingest", "harness-config", "model-interface", "daily-check"]);
const caption = (name: string): string => {
  const key = name.replace(/\.png$/, "");
  if (FORCED.has(key)) return "The demo's own screen, with the situation forced for the picture (the browser tests force it the same way).";
  if (DRAWN.has(key)) return key === "daily-check" ? "Real output of this repo's code, drawn as text; the check was run against a stand-in server because the live demo is not deployed yet." : "Real output or source of this repo's code, drawn as text.";
  return "Captured from the running demo (with a stand-in model that returns saved answers).";
};
// A screen picture exists in a light and a dark version (the dark one is named -dark.png); the page shows the one that matches the theme. Pictures of code and the phone are single.
const pictureHtml = (name: string, alt: string): string => {
  const dark = name.replace(/\.png$/, "-dark.png");
  const img = (file: string, cls: string) => `<img class="${cls}" src="/shots/${file}" alt="${esc(alt)}" loading="lazy">`;
  return existsSync(`docs/shots/${dark}`) ? img(name, "shot shot-light") + img(dark, "shot shot-dark") : img(name, "shot");
};
const intro = [
  "This is a sample project with made-up data. Brightnook Home Services is an invented company, and its 14 documents, prices and rules were written for this demo. Nothing here is client work.",
  "It answers questions about a set of documents and shows the exact page and quoted words behind every answer. If the documents do not say, it says so, and offers a person.",
];
const problem = [
  "A team that puts its own documents behind a chat box has one risk that matters: an answer that sounds right and is not. The usual fix is to ask people to trust the tool. This sample takes the opposite route: every answer carries a quote from a named page, code checks that the quote is really on that page, and anything that cannot be checked is not shown.",
];
const proof = [
  "80 test questions were written before the answering code: 40 to tune on and 40 held back for the final run. They include questions the documents cannot answer, questions that need a person, and attempts to misuse the assistant.",
  "Code, not a language model, decides four scores for each question: the right answer, the right source page, the right refusal, and the cost. Seven pass marks were set before any run, and a failed one is shown, not hidden.",
  "The browser tests run on a laptop browser, an Android phone profile and an iPhone profile. Every screen is checked with axe-core against WCAG 2.2 AA in light and dark on those three profiles, and the layout is checked for sideways scrolling at six screen widths.",
  "What the quote check does not do: it proves the quoted words are on the cited page, not that the answer says what the quote says. The test questions score the answers themselves for that.",
  "The accessibility check is automated (axe-core) on every screen in both themes; a manual screen-reader pass is not part of this sample yet.",
  "The same test harness can be pointed at someone else's question-answering system, to audit it with the same method.",
  "The Test report screen publishes the latest run. Until the first run on the real model is done, it shows a development run with a stand-in model, labelled as such. This page quotes no quality number that has not been measured.",
];
const notIn = "These parts are built and tested, and switched off in the public demo. Each one says so where you would use it.";
const swap = [
  "The chat model, the embedding model, the re-ranker and the vector store each sit behind one small interface and are chosen by settings, so a client's own model or key can replace the demo's. Costs have a daily cap, and a daily check asks three fixed questions and fails its run if an answer is wrong; GitHub is set up to email the owner about a failed run (the email has not been confirmed yet).",
];

const md: string[] = ["# Document Q&A that shows its page", "", "A sample project with made-up data", ""];
// The key facts first, as a customer-story page opens. Each number is a count of something in this repo (14 documents, 60 pages, 80 questions, 7 pass marks).
const published = existsSync("public/results/index.json") ? (JSON.parse(readFileSync("public/results/index.json", "utf8")) as { id: string; release: boolean }[]).filter((r) => r.release).map((r) => JSON.parse(readFileSync(`public/results/${r.id}.json`, "utf8")) as RunReport) : [];
const glance = glanceFacts(published);
md.push("**At a glance:** " + glance.map(([n, t]) => `${n} ${t}`).join("; "), "");
const html: string[] = [`<div class="glance" data-testid="glance">${glance.map(([n, t]) => `<div class="fact"><strong>${esc(n)}</strong><span>${esc(t)}</span></div>`).join("")}</div>`, "<h2>A sample project with made-up data</h2>"];
const p = (t: string) => { md.push(t, ""); html.push(`<p>${esc(t)}</p>`); };
const h2 = (t: string) => { md.push(`## ${t}`, ""); html.push(`<h2>${esc(t)}</h2>`); };
const list = (items: string[]) => { md.push(...items.map((i) => `- ${i}`), ""); html.push(`<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`); };

intro.forEach(p);
h2("The problem"); problem.forEach(p);
h2("What it does");
for (const f of features.filter((x) => x.in_demo)) {
  md.push(`### ${f.feature}`, "", f.benefit, "");
  html.push(`<div class="feature"><h3>${esc(f.feature)}</h3><p>${esc(f.benefit)}</p>`);
  if (f.shown) { const name = f.shown.replace(/^docs\/shots\//, ""); md.push(`![${f.feature}](shots/${name})`, ""); html.push(`<figure>${pictureHtml(name, f.feature)}<figcaption>${esc(caption(name))}</figcaption></figure>`); }
  html.push("</div>");
}
h2("Built and tested, not in the public demo"); p(notIn);
for (const f of features.filter((x) => !x.in_demo)) {
  md.push(`### ${f.feature}`, "", f.benefit, "", f.not_in_demo ?? "", "");
  html.push(`<div class="feature"><h3>${esc(f.feature)}</h3><p>${esc(f.benefit)}</p><p class="not-in-demo">${esc(f.not_in_demo ?? "")}</p>`);
  if (f.shown) { const name = f.shown.replace(/^docs\/shots\//, ""); md.push(`![${f.feature}](shots/${name})`, ""); html.push(`<figure>${pictureHtml(name, f.feature)}<figcaption>${esc(caption(name))}</figcaption></figure>`); }
  html.push("</div>");
}
h2("How I know it works"); list(proof);
h2("Swapping the parts"); swap.forEach(p);
h2("Try it");
md.push("[Try the demo](/)", ""); html.push('<p><a class="btn primary" href="/">Try the demo</a></p>');

writeFileSync("docs/case-study.md", md.join("\n"));
mkdirSync("public/fragments", { recursive: true });
writeFileSync("public/fragments/case-study.json", JSON.stringify({ html: html.join("\n") + "\n" }));
if (existsSync("docs/shots")) {
  mkdirSync("public/shots", { recursive: true });
  for (const f of readdirSync("docs/shots")) if (f.endsWith(".png")) copyFileSync(`docs/shots/${f}`, `public/shots/${f}`);
}
console.log(`case study written: ${features.length} features`);
