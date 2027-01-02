import type { Page } from "@playwright/test";
import { openQuestions, POINTS, streamAnswers } from "./helpers.ts";
import company from "../config/company.json" with { type: "json" };

/** Every state a visitor can meet, so a check of how things look can be run on all of them (lesson room-inside-controls). `on` limits a state to one layout. */
export type State = { name: string; on?: "phone" | "laptop"; go: (page: Page) => Promise<void> };
type Group = "Answered with a source" | "Not found in the documents" | "Talk to a person";
const id = (p: Page, t: string) => p.getByTestId(t).first();
const ask = async (p: Page) => { await p.goto("/"); await p.locator('[data-testid=example][data-group="Talk to a person"]').first().waitFor(); };
const tap = async (p: Page, g: Group) => { await ask(p); await p.locator(`[data-testid=example][data-group="${g}"]`).first().click(); await id(p, "answer").waitFor(); };
const type = async (p: Page, q: string) => { await id(p, "question-input").fill(q); await id(p, "ask-button").click(); };
const refuse = (status: number, message: string, shows: string) => async (p: Page) => { await p.route("**/api/ask", (r) => r.fulfill({ status, json: { error: "x", message } })); await ask(p); await type(p, "What is the call-out fee?"); await id(p, shows).waitFor(); };
const status = (json: unknown) => async (p: Page) => { await p.route("**/api/status", (r) => r.fulfill({ json })); await ask(p); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const report = async (p: Page, path = "/report") => { await p.goto(path); await openQuestions(p); };
const inbox = async (p: Page) => { await p.goto("/inbox"); await id(p, "inbox-card").waitFor(); };
const drawer = async (p: Page) => { await p.getByRole("button", { name: /menu/i }).click(); await id(p, "drawer-close").waitFor(); await p.waitForTimeout(250); };
const marked = async (p: Page) => { await tap(p, "Answered with a source"); await id(p, "source-link").click(); await p.getByTestId("page-hit").first().waitFor({ state: "attached" }); };
const missed = { request_id: "r", status: "not_in_documents", nearest: [{ doc_id: 1, page: 3 }, { doc_id: 13, page: 1 }, { doc_id: 9, page: 8 }], parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 };
const answers = (p: Page, json: object) => p.route("**/api/ask", (r) => r.fulfill({ json: { ...missed, nearest: [], ...json } }));
const rest = async (p: Page, json: object) => { await p.clock.setFixedTime(new Date("2026-12-30T04:00:00Z")); await p.route("**/api/status", (r) => r.fulfill({ json: { back_at: "2026-12-31T00:00:00.000Z", checked_at: ago(3), check_ok: true, ...json } })); };

/** Two frames: the page scrolls to the question box in the frame after it was entered, and a click sent before that lands beside the button. */
const settled = (p: Page) => p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
export const STATES: State[] = [
  { name: "ask", go: ask },
  { name: "ask-typed", go: async (p) => { await ask(p); await id(p, "question-input").fill("My dishwasher shows E24 and the water does not drain. ".repeat(5)); } },
  { name: "working", go: async (p) => { await p.route("**/api/ask", () => {}); await ask(p); await type(p, "What is the call-out fee?"); await id(p, "step-text").waitFor(); } },
  { name: "answer", go: (p) => tap(p, "Answered with a source") },
  { name: "answer-examples-open", go: async (p) => { await tap(p, "Answered with a source"); await p.locator("details.examples summary").click(); await p.locator("details.examples").scrollIntoViewIfNeeded(); } },
  { name: "answer-second", go: async (p) => { await ask(p); await p.locator('[data-testid=example][data-group="Answered with a source"]').nth(1).click(); await id(p, "answer").waitFor(); } },
  { name: "not-found", go: (p) => tap(p, "Not found in the documents") },
  { name: "not-found-live", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: missed })); await ask(p); await type(p, "Do you repair garden sheds?"); await id(p, "not-in-docs").waitFor(); } },
  { name: "two-misses", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: missed })); await ask(p); await type(p, "Do you repair garden sheds?"); await id(p, "not-in-docs").waitFor(); await type(p, "Do you repair fences?"); await id(p, "offer-accept").waitFor(); } },
  { name: "first-view", go: async (p) => { await p.route("**/app.js", (r) => r.fulfill({ contentType: "text/javascript", body: "" })); await p.goto("/"); await p.locator("#first-q").waitFor(); } },
  { name: "answer-live", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: { ...missed, status: "answered", model: "anthropic:claude-sonnet-5-6", parts: [{ text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] }] } })); await ask(p); await type(p, "How long is the labour warranty?"); await id(p, "live-note").waitFor(); } },
  { name: "unchecked", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: { ...missed, status: "unchecked", message: "x", nearest: [{ doc_id: 2, page: 1 }, { doc_id: 2, page: 3 }] } })); await ask(p); await type(p, "How long is the labour warranty?"); await id(p, "answer").waitFor(); } },
  { name: "reloaded", go: async (p) => { await p.route("**/api/ask", () => {}); await ask(p); await type(p, "What is the call-out fee?"); await id(p, "step-text").waitFor(); await p.reload(); await id(p, "reload-note").waitFor(); } },
  { name: "hand-off", go: async (p) => { await tap(p, "Talk to a person"); await id(p, "handoff-card").waitFor(); } },
  { name: "limit", go: refuse(429, "That is enough hand-offs for today. Questions still work.", "limit-message") },
  { name: "paused", go: async (p) => { await rest(p, { state: "paused", live_left: 5 }); await ask(p); await p.locator(".composer.resting").waitFor(); } },
  { name: "paused-answer", go: async (p) => { await rest(p, { state: "paused", live_left: 5 }); await tap(p, "Answered with a source"); await p.locator(".composer.resting").waitFor(); } },
  { name: "used", go: async (p) => { await rest(p, { state: "ok", live_left: 0 }); await ask(p); await p.locator(".composer.resting").waitFor(); } },
  { name: "money", go: async (p) => { await rest(p, { state: "paused", live_left: 5, back_at: null }); await ask(p); await p.locator(".composer.resting").waitFor(); } },
  { name: "elsewhere", go: async (p) => { await rest(p, { state: "elsewhere", live_left: 5 }); await ask(p); await p.locator(".composer.resting").waitFor(); } },
  { name: "refused", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ status: 502, json: { message: "I can't answer that question. Ask another one, or try an example.", refused: true } })); await ask(p); await type(p, "What is the call-out fee?"); await id(p, "error-message").waitFor(); } },
  { name: "short", go: async (p) => { await answers(p, { status: "answered", short: true, parts: [{ text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] }] }); await ask(p); await type(p, "How long is the labour warranty?"); await id(p, "answer").waitFor(); } },
  { name: "pages-found", go: async (p) => { await ask(p); const s = await streamAnswers(p); await ask(p); await type(p, "What does an evening visit cost if I cancel it?"); await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }, { doc_id: 6, page: 1 }, { doc_id: 5, page: 2 }, { doc_id: 4, page: 1 }, { doc_id: 1, page: 2 }, { doc_id: 7, page: 1 }] }); await id(p, "pages-found").waitFor(); } },
  { name: "points-arriving", go: async (p) => { await ask(p); const s = await streamAnswers(p); await ask(p); await type(p, "What does an evening visit cost if I cancel it?"); await s.send({ event: "pages", pages: [{ doc_id: 5, page: 1 }] }, { event: "point", part: POINTS[0] }, { event: "point", part: POINTS[1] }); await id(p, "worked-out").waitFor(); } },
  { name: "long-arriving", go: async (p) => { await ask(p); const s = await streamAnswers(p); await ask(p); await type(p, "How long is the warranty on a repair?"); await s.send(...Array.from({ length: 9 }, (_, i) => ({ event: "point", part: POINTS[i % 3] }))); await id(p, "step-text").waitFor(); } },
  { name: "worked-out", go: async (p) => { await answers(p, { status: "answered", parts: POINTS }); await ask(p); await type(p, "What do I pay?"); await id(p, "worked-out").waitFor(); } },
  { name: "cut-short", go: async (p) => { await ask(p); const s = await streamAnswers(p); await ask(p); await type(p, "What does an evening visit cost?"); await s.send({ event: "point", part: POINTS[0] }); await s.lose(); await id(p, "left-out").waitFor(); } },
  { name: "too-long", go: async (p) => { await ask(p); await id(p, "question-input").fill("My dishwasher shows E24 and the water does not drain. ".repeat(7)); } },
  { name: "words-only", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: true, live_left: 5, search: "words" })(p); await p.goto("/how-it-works"); await id(p, "words-only").waitFor(); } },
  { name: "trouble", go: async (p) => { await rest(p, { state: "paused", reason: "trouble", live_left: 5, back_at: "2026-12-30T04:15:00.000Z" }); await ask(p); await p.locator(".composer.resting").waitFor(); } },
  { name: "example-miss", go: async (p) => { await ask(p); await p.locator('[data-testid=example][data-group="Not found in the documents"]').nth(1).click(); await id(p, "near-line").waitFor(); } },
  { name: "danger", go: async (p) => { await answers(p, { status: "handoff", reason: "danger", handed_off: true, message: "I've passed this to the support team, marked urgent.", safety: { ...company.safety.danger, also: { lang: "de", text: "Wenn Sie in Gefahr sind, verlassen Sie das Gebäude und rufen Sie den Notruf." } } }); await ask(p); await type(p, "Es riecht nach Gas"); await id(p, "safety").waitFor(); } },
  { name: "danger-not-passed", go: async (p) => { await answers(p, { status: "handoff", reason: "danger", handed_off: false, message: "x", safety: company.safety.flood }); await ask(p); await type(p, "water everywhere"); await id(p, "safety").waitFor(); } },
  { name: "left-out", go: async (p) => { await answers(p, { status: "answered", dropped: 2, left: [{ doc_id: 2, page: 3 }, { what: "date" }], parts: [{ text: "Labour is covered for 12 months.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }] }] }); await ask(p); await type(p, "How long is the labour warranty?"); await id(p, "left-out").waitFor(); } },
  { name: "not-confirmed", go: async (p) => { await answers(p, { status: "answered", dropped: 2, lost: "date", left: [{ doc_id: 2, page: 3 }], parts: [{ text: "The page says: “Labour (our work) 12 months From the date the repair is completed”.", citations: [{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months From the date the repair is completed", verified: true }] }] }); await ask(p); await type(p, "How long is the labour warranty?"); await id(p, "left-out").waitFor(); } },
  { name: "complaint", go: async (p) => { await ask(p); await p.locator('[data-testid=example][data-group="Talk to a person"]').nth(1).click(); await id(p, "handoff-card").waitFor(); } },
  { name: "error", go: refuse(502, "Something went wrong on our side. Try again, or try an example.", "error-message") },
  { name: "offline", go: async (p) => { await ask(p); await p.context().setOffline(true); await type(p, "What is the call-out fee?"); await id(p, "offline-message").waitFor(); await p.context().setOffline(false); } },
  { name: "standby", go: status({ state: "standby", standby_since: "2026-12-14" }) },
  { name: "check-failed", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: false, live_left: 5 })(p); } },
  { name: "check-late", go: async (p) => { await status({ state: "ok", checked_at: ago(53), check_ok: true, live_left: 0 })(p); } },
  { name: "menu", on: "phone", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: true, live_left: 5 })(p); await drawer(p); } },
  { name: "menu-check-failed", on: "phone", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: false, live_left: 5 })(p); await drawer(p); } },
  { name: "person-failed", go: async (p) => { await p.route("**/api/handoff", (r) => r.fulfill({ status: 500, json: { message: "Something went wrong on our side. Try again, or try an example." } })); await tap(p, "Answered with a source"); await id(p, "handoff-aside").getByRole("button", { name: "Talk to a person" }).click(); await id(p, "error-message").waitFor(); } },
  { name: "limit-while-typing", go: async (p) => { await p.route("**/api/ask", async (r) => { await id(p, "question-input").fill("and parts?"); await rest(p, { state: "ok", live_left: 0 }); await r.fulfill({ status: 429, json: { message: "x", live_left: 0, back_at: "2026-12-31T00:00:00.000Z" } }); }); await ask(p); await type(p, "How long is labour covered after you repair a dishwasher?"); await id(p, "unasked").waitFor(); } },
  { name: "danger-too-long", go: async (p) => { await ask(p); await id(p, "question-input").fill(`I smell gas in the kitchen. ${"We moved the dryer and the boxes. ".repeat(10)}`); await settled(p); await id(p, "ask-button").click({ force: true }); await id(p, "safety").waitFor(); } },
  { name: "danger-unchecked", go: async (p) => { await ask(p); await p.route("**/api/safety", (r) => r.abort()); await id(p, "question-input").fill("I smell gas in the kitchen. ".repeat(13)); await settled(p); await id(p, "ask-button").click({ force: true }); await id(p, "unchecked-safety").waitFor(); } },
  { name: "documents", go: async (p) => { await p.goto("/documents"); await id(p, "doc-row").waitFor(); } },
  { name: "page", go: async (p) => { await p.goto("/documents/2/1"); await id(p, "page-image").waitFor(); await id(p, "page-text").waitFor(); } },
  { name: "page-replaced", go: async (p) => { await p.goto("/documents/3/2"); await id(p, "page-image").waitFor(); await id(p, "page-text").waitFor(); } },
  { name: "page-marked", go: marked },
  { name: "page-enlarged", go: async (p) => { await marked(p); await p.getByRole("button", { name: /enlarge/i }).click(); await p.locator("dialog[open]").waitFor(); } },
  { name: "page-missing", go: async (p) => { await p.goto("/documents/2/99"); await p.waitForTimeout(500); } },
  { name: "report", go: (p) => report(p) },
  { name: "report-folded", on: "phone", go: async (p) => { await p.goto("/report"); await id(p, "report-summary").waitFor(); } },
  { name: "report-missed-only", go: async (p) => { await report(p); await id(p, "failed-only").check(); } },
  { name: "report-details-open", go: async (p) => { await report(p); await p.locator("main details").evaluateAll((all) => { for (const d of all) (d as HTMLDetailsElement).open = true; }); } },
  { name: "report-missing", go: async (p) => { await p.goto("/report/no-such-run"); await p.waitForTimeout(500); } },
  { name: "inbox", go: inbox },
  { name: "inbox-open", go: async (p) => { await inbox(p); for (const s of await p.locator("[data-testid=inbox-card] summary").all()) await s.click(); } },
  { name: "inbox-own", go: async (p) => { await tap(p, "Talk to a person"); await id(p, "handoff-card").waitFor(); await inbox(p); } },
  { name: "how-it-works", go: async (p) => { await p.goto("/how-it-works"); await id(p, "built-with").waitFor(); } },
];
