import type { Page } from "@playwright/test";

/** Every state a visitor can meet, so a check of how things look can be run on all of them (lesson room-inside-controls). `on` limits a state to one layout. */
export type State = { name: string; on?: "phone" | "laptop"; go: (page: Page) => Promise<void> };
type Group = "Answered with a source" | "Not in the documents" | "Talk to a person";
const id = (p: Page, t: string) => p.getByTestId(t).first();
const ask = async (p: Page) => { await p.goto("/"); await p.locator('[data-testid=example][data-group="Talk to a person"]').first().waitFor(); };
const tap = async (p: Page, g: Group) => { await ask(p); await p.locator(`[data-testid=example][data-group="${g}"]`).first().click(); await id(p, "answer").waitFor(); };
const type = async (p: Page, q: string) => { await id(p, "question-input").fill(q); await id(p, "ask-button").click(); };
const refuse = (status: number, message: string, shows: string) => async (p: Page) => { await p.route("**/api/ask", (r) => r.fulfill({ status, json: { error: "x", message } })); await ask(p); await type(p, "What is the call-out fee?"); await id(p, shows).waitFor(); };
const status = (json: unknown) => async (p: Page) => { await p.route("**/api/status", (r) => r.fulfill({ json })); await ask(p); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const report = async (p: Page, path = "/report") => { await p.goto(path); await id(p, "result-row").waitFor(); };
const inbox = async (p: Page) => { await p.goto("/inbox"); await id(p, "inbox-card").waitFor(); };
const drawer = async (p: Page) => { await p.getByRole("button", { name: /menu/i }).click(); await id(p, "drawer-close").waitFor(); await p.waitForTimeout(250); };
const marked = async (p: Page) => { await tap(p, "Answered with a source"); await id(p, "source-link").click(); await p.getByTestId("page-hit").first().waitFor({ state: "attached" }); };
const missed = { request_id: "r", status: "not_in_documents", parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 };

export const STATES: State[] = [
  { name: "ask", go: ask },
  { name: "ask-typed", go: async (p) => { await ask(p); await id(p, "question-input").fill("My dishwasher shows E24 and the water does not drain. ".repeat(5)); } },
  { name: "working", go: async (p) => { await p.route("**/api/ask", () => {}); await ask(p); await type(p, "What is the call-out fee?"); await id(p, "step-text").waitFor(); } },
  { name: "answer", go: (p) => tap(p, "Answered with a source") },
  { name: "answer-examples-open", go: async (p) => { await tap(p, "Answered with a source"); await p.locator("details.examples summary").click(); await p.locator("details.examples").scrollIntoViewIfNeeded(); } },
  { name: "answer-second", go: async (p) => { await ask(p); await p.locator('[data-testid=example][data-group="Answered with a source"]').nth(1).click(); await id(p, "answer").waitFor(); } },
  { name: "not-found", go: (p) => tap(p, "Not in the documents") },
  { name: "not-found-live", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: missed })); await ask(p); await type(p, "Do you repair garden sheds?"); await id(p, "not-in-docs").waitFor(); } },
  { name: "two-misses", go: async (p) => { await p.route("**/api/ask", (r) => r.fulfill({ json: missed })); await ask(p); await type(p, "Do you repair garden sheds?"); await id(p, "not-in-docs").waitFor(); await type(p, "Do you repair fences?"); await id(p, "offer-accept").waitFor(); } },
  { name: "hand-off", go: async (p) => { await tap(p, "Talk to a person"); await id(p, "handoff-card").waitFor(); } },
  { name: "limit", go: refuse(429, "You've used today's 5 live questions. They reset in 5 hours (00:00 UTC). The examples still work.", "limit-message") },
  { name: "paused", go: refuse(503, "Live questions are paused for today. They restart in 5 hours (00:00 UTC). The examples still work.", "limit-message") },
  { name: "error", go: refuse(502, "Something went wrong on our side. Try again, or try an example.", "error-message") },
  { name: "offline", go: async (p) => { await ask(p); await p.context().setOffline(true); await type(p, "What is the call-out fee?"); await id(p, "offline-message").waitFor(); await p.context().setOffline(false); } },
  { name: "standby", go: status({ state: "standby", standby_since: "2026-12-14" }) },
  { name: "check-failed", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: false, live_left: 5 })(p); } },
  { name: "check-late", go: async (p) => { await status({ state: "ok", checked_at: ago(53), check_ok: true, live_left: 0 })(p); } },
  { name: "menu", on: "phone", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: true, live_left: 5 })(p); await drawer(p); } },
  { name: "menu-check-failed", on: "phone", go: async (p) => { await status({ state: "ok", checked_at: ago(3), check_ok: false, live_left: 5 })(p); await drawer(p); } },
  { name: "documents", go: async (p) => { await p.goto("/documents"); await id(p, "doc-row").waitFor(); } },
  { name: "page", go: async (p) => { await p.goto("/documents/2/1"); await id(p, "page-image").waitFor(); await id(p, "page-text").waitFor(); } },
  { name: "page-replaced", go: async (p) => { await p.goto("/documents/3/2"); await id(p, "page-image").waitFor(); await id(p, "page-text").waitFor(); } },
  { name: "page-marked", go: marked },
  { name: "page-enlarged", go: async (p) => { await marked(p); await p.getByRole("button", { name: /enlarge/i }).click(); await p.locator("dialog[open]").waitFor(); } },
  { name: "page-missing", go: async (p) => { await p.goto("/documents/2/99"); await p.waitForTimeout(500); } },
  { name: "report", go: (p) => report(p) },
  { name: "report-missed-only", go: async (p) => { await report(p); await id(p, "failed-only").check(); } },
  { name: "report-details-open", go: async (p) => { await report(p); await p.locator("main details").evaluateAll((all) => { for (const d of all) (d as HTMLDetailsElement).open = true; }); } },
  { name: "report-missing", go: async (p) => { await p.goto("/report/no-such-run"); await p.waitForTimeout(500); } },
  { name: "inbox", go: inbox },
  { name: "inbox-open", go: async (p) => { await inbox(p); for (const s of await p.locator("[data-testid=inbox-card] summary").all()) await s.click(); } },
  { name: "inbox-own", go: async (p) => { await tap(p, "Talk to a person"); await id(p, "handoff-card").waitFor(); await inbox(p); } },
  { name: "how-it-works", go: async (p) => { await p.goto("/how-it-works"); await id(p, "built-with").waitFor(); } },
];
