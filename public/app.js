// Document Q&A sample (made-up data). One small module, no framework and no build step; every screen is a real path
// (/, /documents, /report, /inbox, /how-it-works) so deep links and Back work. Model text is only ever set as text, never as HTML.

import { findRange, markRects, nearLine, quoteLines, unitsOf, wholeRange, PAGE_W, PAGE_H } from "/geo.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Builds an element. `class`, `text`, `on<event>` and `data-*` attributes are handled; children may be nodes, strings or arrays. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}

// One icon set (outline, 24 px grid). These strings are fixed text written here, never model or user text.
const ICONS = {
  ask: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  documents: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  report: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  how: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  warning: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  send: '<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
  page: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  cross: '<path d="M18 6 6 18M6 6l12 12"/>',
  enlarge: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
};
function icon(name, attrs = {}) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  svg.innerHTML = ICONS[name] ?? "";
  return svg;
}

// ---------------------------------------------------------------- state
/** The company's name, its first words and the document count are in index.html, written there from config/company.json (scripts/page.ts). */
const PAGE = { name: $(".topbar-title [data-fill]").textContent, heading: $(".first-ask h1").textContent, help: $(".first-ask .help").textContent, question: $("#first-q").placeholder, documents: Number(document.documentElement.dataset.documents), covers: document.documentElement.dataset.covers, madeUp: document.documentElement.dataset.madeUp === "true", safety: document.documentElement.dataset.safety, safetySource: document.documentElement.dataset.safetySource, safetyHref: document.documentElement.dataset.safetyHref };
const HELP = {
  ask: PAGE.help,
  documents: PAGE.documents === 1 ? "Every answer comes from this document. Open it to read it page by page." : `Every answer comes from these ${PAGE.documents} documents. Open one to read it page by page.`,
  report: "40 fixed questions, asked three times each, against pass marks set before the test.",
  inbox: "Where a request for a person would land. Only this browser can see yours, and they are deleted after 30 days.",
  how: "A short, plain explanation of what happens to your question, and what this demo will not do.",
};
const MESSAGES = {
  offline: "You're offline. Examples need a connection too.",
  error: "Something went wrong on our side. Try again, or try an example.",
  noExamples: "Something went wrong on our side.",
  notFound: "I couldn't find this in the documents.",
  notFoundNext: `They cover ${PAGE.covers}. If your question is about one of these, try it in other words.`,
  refused: `I can't answer that question. I can help with ${PAGE.covers}.`,
  held: "I found pages about this, but I couldn't check my answer against them.",
  heldNext: "So I'm not showing it. You can read the pages, or pass your question to a person.",
  handoffLine: "I've passed this to the support team.", // the server sends the line for the reason; this is for an answer kept from before
  demoLine: PAGE.madeUp ? "Sent to the demo inbox: no real team sees it. A real version first asks how to reach you." : "",
  dangerPassed: PAGE.madeUp ? "This is a demo, so nobody has been told. In a real company this would reach the support team at once, marked urgent." : "I've passed this to the support team, marked urgent.",
  cut: "The connection stopped before it was complete. The figures and quotes above are checked, not the meaning.",
  checkFailed: "The last self-check failed, so live questions may not work now. The examples do.",
};
const STATUS = {
  answered: { label: "Answered, with sources", icon: "check" },
  not_in_documents: { label: "Not found in the documents", icon: "help" },
  unchecked: { label: "Answer held back", icon: "help" },
  handoff: { label: "Passed to a person", icon: "user" },
};
/** An answer with a gap in it: a point left out, a part the pages do not cover, the short version, or a lost connection. */
const PARTLY = { label: "Partly answered", icon: "help" };
/** The answer itself failed its check twice, and only points beside it are left: the visitor reads that first. */
const NOT_CONFIRMED = { label: "Main point not confirmed", icon: "help" };
const LOST = { amount: "the amount I worked out", date: "the date I worked out", length: "the length of time I worked out", figure: "the figure I worked out", main: "the main point of this answer" };
/** A second point about the very thing the first line names as missing: said once is enough. */
const twin = (v, l) => !!v.lost && l.what === v.lost;
/** The points that were left out, each by what it was about: what was worked out, or the page it came from. */
function leftWords(v, count) {
  const names = (v.left ?? []).filter((l) => !twin(v, l)).map((l) => (l.what ? LOST[l.what] : l.doc_id ? `a point from ${docTitle(l.doc_id)}, page\u00a0${l.page}` : "one point"));
  const each = [...new Set(names)].map((n) => { const k = names.filter((x) => x === n).length; return k === 1 ? n : n.replace(/^(?:a|one) point/, `${k} points`).replace(/^the (\w+)/, `${k} $1s`); });
  const list = names.length === count && each.length <= 3 ? each : [count === 1 ? "one point" : `${count} points`];
  return `I ${v.lost ? "also " : ""}left out ${list.length > 1 ? `${list.slice(0, -1).join("; ")}; and ${list.at(-1)}` : list[0]}, because I couldn't confirm ${count === 1 ? "it" : "them"}.`;
}
/** How often the check itself takes a right answer away, measured on questions it was not built on (docs/release/new-questions.json; docs/what-broke.md, item 17). */
const CHECK_COST = "On 31 December 2026, 49 new questions were asked three times each, and the check took the main point out of 5 of 147 answers. After that was fixed, 50 more new questions lost none of 147; the other 3 of their 150 answers went to a person.";
const lostWords = (what) => `I couldn't confirm ${LOST[what] ?? LOST.main}, so I'm not showing it. The figures and quotes below are checked, not the meaning.`;
/** A danger message is not called "passed to a person": the box under the badge may say that nobody has been told. */
const SAFETY_FIRST = { label: "Safety first", icon: "warning" };

const state = {
  manifest: null, boxes: null, groups: null, status: null, liveLeft: null,
  view: null,          // what the conversation area shows: working, answer or message
  misses: 0, offer: false, busy: false, lastQuestion: "", draft: "",
  unasked: "",         // a question that met the day's limit while something else stood in the box
};
/** Kept for this browser tab only: a reload, or Back from another site, shows the last answer again, and a question that was still waiting goes back in the box (review finding 11). Opening the address afresh starts afresh. index.html's first script makes the same choice. */
const KEPT = "ask";
function keepAnswer() {
  try {
    // Safari ends a waiting request before the page goes, which reads as a lost connection: that question is kept as still waiting.
    const v = state.view?.unanswered ? { kind: "working", question: state.view.unanswered, safety: state.view.safety } : state.view;
    const kept = v?.kind === "answer" || v?.kind === "working" ? { ...v, failed: undefined } : null;
    if (kept || state.unasked) sessionStorage.setItem(KEPT, JSON.stringify({ view: kept, unasked: state.unasked, misses: state.misses, offer: state.offer, lastQuestion: state.lastQuestion }));
    else sessionStorage.removeItem(KEPT);
  } catch {}
}
function restoreAnswer() {
  let k = null;
  if (performance.getEntriesByType("navigation")[0]?.type === "navigate") return;
  try { k = JSON.parse(sessionStorage.getItem(KEPT) ?? "null"); } catch {}
  if (typeof k?.unasked === "string") state.unasked = k.unasked;
  if (!k?.view || typeof k.view.question !== "string") return;
  Object.assign(state, { misses: Number(k.misses) || 0, offer: !!k.offer, lastQuestion: String(k.lastQuestion ?? "") });
  if (k.view.kind === "answer") state.view = k.view;
  else { state.draft = k.view.question; state.view = { kind: "message", variant: "reloaded", message: "The answer did not arrive. Your question is back in the box.", retry: false, unanswered: k.view.question, safety: k.view.safety ?? null }; }
}
/** Each example has an address of its own ("/?example=ex-error-e24") to send to someone. A typed question never goes into the address. */
let wantedExample = new URLSearchParams(location.search).get("example");
function syncAddress() {
  if (wantedExample || location.pathname !== "/" || mounted !== "ask") return;
  const id = state.view?.kind === "answer" ? state.view.saved?.id : null, want = id ? `?example=${encodeURIComponent(id)}` : "";
  if (location.search !== want) history.replaceState(history.state, "", `/${want}`);
}
let mounted = null;   // the screen now on the page
let opener = null;    // the element that opened the page view, so focus goes back to it

function sessionId() {
  try {
    let id = localStorage.getItem("session_id");
    if (!id || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) { id = crypto.randomUUID(); localStorage.setItem("session_id", id); }
    return id;
  } catch { return (sessionId.memory ??= crypto.randomUUID()); }
}

async function getJson(url, init) {
  const res = await fetch(url, init);
  const type = res.headers.get("content-type") ?? "";
  const body = type.includes("json") ? await res.json().catch(() => null) : null;
  return { res, body };
}
async function loadManifest() {
  if (state.manifest) return state.manifest;
  const { res, body } = await getJson("/docs/manifest.json");
  if (!res.ok || !Array.isArray(body)) throw new Error("manifest");
  return (state.manifest = body);
}
async function loadGeo() {
  if (state.geo) return state.geo;
  const { res, body } = await getJson("/docs/geo.json");
  if (!res.ok || !body) throw new Error("geo");
  return (state.geo = body);
}
let blocksComing = null; // one request, however many ask for it; a failed one is asked for again
const loadBlocks = () => (blocksComing ??= getJson("/docs/pages.json").then(({ res, body }) => { if (!res.ok || !body) throw new Error("pages"); return (state.blocks = body); }).catch((e) => { blocksComing = null; throw e; }));
/** True while something stands on the page that had to do without the list of documents ("Document 5"). */
let unnamed = false;
const docById = (id) => { if (!state.manifest) unnamed = true; return state.manifest?.find((d) => d.id === id); };
const docTitle = (id) => docById(id)?.title ?? `Document ${id}`;

// ---------------------------------------------------------------- shell: nav (its links are in index.html, so they show at once), theme, status
function markNav(screen) {
  for (const a of document.querySelectorAll(".nav-item")) {
    if (a.dataset.screen === screen) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
}
/** On a laptop the byline and the status line live in the footer; on a phone they are part of the drawer, after the theme choice. */
function placeFoot() {
  const foot = $("#site-foot"), side = $("#sidebar-foot"), block = $(".status-block"), byline = $(".byline"), theme = $(".theme-switch");
  if (!foot || !side || !block || !byline || !theme) return;
  if (matchMedia("(max-width: 59.99em)").matches) side.append(theme, block, byline); else foot.append(byline, block, theme);
}
function initTheme() {
  let saved = "system";
  try { saved = localStorage.getItem("theme") ?? "system"; } catch {}
  for (const input of document.querySelectorAll('input[name="theme"]')) {
    input.checked = input.value === saved;
    input.addEventListener("change", () => {
      const v = input.value;
      if (v === "system") { delete document.documentElement.dataset.theme; try { localStorage.removeItem("theme"); } catch {} }
      else { document.documentElement.dataset.theme = v; try { localStorage.setItem("theme", v); } catch {} }
    });
  }
}
/** Content behind a drawer or a full-screen sheet cannot be reached by Tab or a screen reader. */
function setInert(els, on) { for (const el of els) if (el) el.inert = on; }
function initMenu() {
  const button = $("#menu-button"), sidebar = $("#sidebar"), scrim = $("#scrim");
  const set = (open, focus = true) => {
    sidebar.classList.toggle("open", open);
    scrim.hidden = !open;
    setInert([$(".skip"), $(".sample-banner"), $(".standby-banner"), $(".topbar"), $(".content"), $("#site-foot")], open); // Tab stays inside the drawer while it is open
    button.setAttribute("aria-expanded", String(open));
    if (open) $(".nav-item", sidebar)?.focus();
    else if (focus) button.focus();
  };
  button.addEventListener("click", () => set(!sidebar.classList.contains("open")));
  scrim.addEventListener("click", () => set(false));
  $('[data-testid="drawer-close"]').addEventListener("click", () => set(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sidebar.classList.contains("open")) set(false); });
  sidebar.addEventListener("click", (e) => { if (e.target.closest("a")) set(false, false); });
}
function describeStatus(s) {
  if (!s) return { text: "Demo status unknown", level: "warn", label: "Demo status" };
  if (s.state === "paused") { const b = backAt(); return { text: !b ? "Paused for now" : b.tomorrow ? `Paused until ${b.time} tomorrow` : `Paused until ${backWords().replace(/^(?:on|at) /, "")}`, level: "warn", label: "Demo status" }; }
  if (s.state === "standby") return { text: "Standby model in use", level: "warn", label: "Demo status" };
  if (!s.checked_at) return { text: "", level: "none", label: "Daily self-check" }; // nothing is shown until a first check has run
  const hours = (Date.now() - new Date(s.checked_at).getTime()) / 3_600_000;
  if (hours >= 48) return { text: `The daily self-check has not reported for ${Math.floor(hours / 24)} days`, level: "warn", label: "Daily self-check" };
  const ago = hours < 1 ? "less than an hour ago" : `${Math.round(hours)} h ago`;
  return s.check_ok === false ? { text: `Checked ${ago}: not working`, level: "bad", label: "Daily self-check" } : { text: `Checked ${ago}: working${s.search === "words" ? ". Searching by keywords alone" : ""}`, level: "ok", label: "Daily self-check" };
}
let answersIn = 0; // how many replies to a question have come in: a status asked for before the last of them is out of date
async function loadStatus() {
  const asked = answersIn;
  // One lost check says nothing new: while questions are used up, that stands until the time they come back.
  const before = state.status, known = resting() && (before?.state === "elsewhere" || before?.back_at === null || new Date(before?.back_at) > new Date()) ? before : null;
  try {
    const { res, body } = await getJson("/api/status", { headers: { "x-session-id": sessionId() } });
    if (asked !== answersIn) return loadStatus(); // it would put back the old number of questions left, and wake a box at rest
    state.status = res.ok ? body : known;
  } catch { if (asked === answersIn) state.status = known; }
  if (!state.status && resting()) state.liveLeft = null; // the time has come, and the server cannot be asked: the next question finds out
  if (state.status && typeof state.status.live_left === "number") state.liveLeft = state.status.live_left;
  const line = $('[data-testid="status-line"]');
  const d = describeStatus(state.status);
  line.textContent = d.text;
  line.dataset.state = d.level;
  $('[data-testid="status-label"]').textContent = d.label;
  $('[data-testid="status-block"]').hidden = d.level === "none";
  const banner = $('[data-testid="standby-banner"]');
  if (state.status?.state === "standby") {
    banner.textContent = `Running on the standby model since ${state.status.standby_since ? utcDay(state.status.standby_since) : "today"}; saved answers and the report come from the main model`;
    banner.hidden = false;
  } else banner.hidden = true;
  const words = $('[data-testid="words-only"]');
  if (words) words.hidden = state.status?.search !== "words";
  refreshComposer();
}

// ---------------------------------------------------------------- routing
function parseRoute(pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/") return { screen: "ask" };
  if (path === "/documents") return { screen: "documents" };
  let m = /^\/documents\/(\d+)\/(\d+)$/.exec(path);
  if (m) return { screen: "documents", pv: { doc: Number(m[1]), page: Number(m[2]) } };
  if (path === "/report") return { screen: "report" };
  m = /^\/report\/([\w.-]+)$/.exec(path);
  if (m) return { screen: "report", run: m[1] };
  if (path === "/inbox") return { screen: "inbox" };
  if (path === "/how-it-works") return { screen: "how" };
  return { screen: "notfound" };
}
const SCREEN_TITLES = { ask: "Ask", documents: "Documents", report: "Test report", inbox: "Staff inbox (demo)", how: "How it works", notfound: "Page not found" };

function navigate(url, { from = null, replace = false, keepScroll = false, focus = true } = {}) {
  const target = new URL(url, location.href);
  history.replaceState({ ...(history.state ?? {}), scrollY: window.scrollY }, "");
  history[replace ? "replaceState" : "pushState"]({ from, pv: !!parseRoute(target.pathname).pv && (!replace || !!history.state?.pv), ...(target.pathname === "/" && state.view ? { answer: true } : {}) }, "", target.pathname + target.search);
  return render({ fresh: true, keepScroll, focus });
}
/**
 * An answer has a step of its own in the browser's history, so Back returns to the first screen instead of leaving the demo (retest row 36).
 * One step however many questions follow. An example opened by its own address is where the visitor came in, so it gets none.
 */
function answerStep() {
  if (!state.view || location.pathname !== "/" || mounted !== "ask" || history.state?.answer) return;
  history.replaceState({ ...(history.state ?? {}), scrollY: window.scrollY }, "", "/");
  history.pushState({ answer: true }, "", location.href);
}
/** Back to the first screen puts the answer away; Forward brings it back. */
function followHistory() {
  if (location.pathname !== "/") return;
  // Back from a source page changes nothing here: drawing the answer again would take the keyboard reader's place from the link they pressed.
  if (history.state?.answer) { if (state.view || !state.putAway) return; state.view = state.putAway; }
  else if (state.view) { state.putAway = state.view.kind === "answer" ? state.view : null; state.view = null; state.exFolded = false; $("#examples")?.setAttribute("open", ""); }
  else return;
  refreshConversation(); refreshComposer();
}

let renderToken = 0;
async function render({ fresh = false, keepScroll = false, focus = false } = {}) {
  const token = ++renderToken;
  const route = parseRoute(location.pathname);
  const hl = new URLSearchParams(location.search).get("hl");
  // A page opened from a source link keeps the Ask screen beside it (the conversation stays); a deep link opens the Documents screen.
  const screen = route.pv && history.state?.from === "ask" && state.view ? "ask" : route.screen;
  if (screen !== mounted || route.screen === "report") {
    mounted = screen;
    await mount(screen, route);
    if (token !== renderToken) return;
    if (fresh && !keepScroll) window.scrollTo(0, 0);
    if (focus) $("#main").focus({ preventScroll: true });
  }
  markNav(screen);
  syncAddress();
  const doc = route.pv && (await loadManifest().catch(() => [])).find((d) => d.id === route.pv.doc); // the tab names the page that is open
  if (token !== renderToken) return;
  document.title = `${doc ? `${doc.title}, page ${route.pv.page}` : route.pv && screen !== "ask" ? "Page view" : SCREEN_TITLES[screen]} - ${PAGE.name} Q&A${PAGE.madeUp ? " (sample project)" : ""}`;
  await updatePageView(route.pv ?? null, hl);
}

let mounting = 0;
async function mount(screen, route) {
  const turn = ++mounting;
  const main = $("#main"), first = screen === "ask" ? $(".first-ask", main) : null;
  if (!first) main.replaceChildren(h("p", { class: "loading muted", text: "Loading…" }));
  // What was typed before this file had loaded is kept, with the cursor where it was; a question already sent is asked now.
  const early = first && $("#first-q", first), typing = early && document.activeElement === early ? [early.selectionStart, early.selectionEnd] : null;
  if (early?.value) state.draft = early.value;
  const build = { ask: askScreen, documents: documentsScreen, report: () => reportScreen(route.run), inbox: inboxScreen, how: howScreen, notfound: notFoundScreen }[screen];
  const node = await build();
  if (turn !== mounting) return; // another screen was opened meanwhile
  main.replaceChildren(screen === "ask" ? node : h("div", { class: "wrap" }, node));
  if (typing) { const q = $("#q"); q.focus({ preventScroll: true }); q.setSelectionRange(...typing); }
  if (first && document.documentElement.dataset.asked) { delete document.documentElement.dataset.asked; $("#composer").requestSubmit(); }
}

function head(screen, title) {
  return h("div", { class: "screen-head" }, h("h1", { text: title }), h("p", { class: "help", "data-testid": "help", text: HELP[screen] ?? "" }));
}

// ---------------------------------------------------------------- Ask
const GROUP_ORDER = ["Answered with a source", "Not found in the documents", "Talk to a person"];
async function askScreen() {
  const root = h("div", { class: "ask", id: "ask-root" });
  // The band is the counter: the heading, one line of help and, while nothing has been answered, the question box. Once an answer shows the box moves to the bottom as a pinned bar.
  const band = h("section", { class: "band", "aria-label": "Ask a question" }, h("div", { class: "wrap", id: "band-wrap" },
    h("h1", { text: PAGE.heading }), h("p", { class: "help", "data-testid": "help", text: HELP.ask }), composer()));
  // The examples fold away once an answer is showing, so the pinned question box never sits on top of half a card; one tap on the summary opens them again.
  const examples = h("details", { class: "examples", id: "examples" }, h("summary", {}, h("h2", { text: "Try an example" })), h("div", { id: "example-groups", class: "example-groups" }));
  examples.open = !state.view;
  examples.addEventListener("toggle", () => { state.examplesOpen = examples.open; });
  const body = h("div", { class: "ask-body" }, h("div", { class: "wrap" },
    h("div", { id: "long-safety" }), h("div", { id: "unchecked" }),
    h("div", { id: "conversation", class: "conversation" }),
    // What a screen reader is told: each point once as it arrives, then that the answer is complete. The answer itself is not a live region, or all of it would be read again.
    h("div", { id: "announce", class: "announce", "data-testid": "announce", role: "log", "aria-live": "polite" }),
    examples,
    // The notes sit after the examples, in the normal flow: inside the sticky box they took half of a phone screen.
    h("div", { class: "composer-notes", id: "composer-notes" },
      h("p", { "data-testid": "one-question-hint", text: "Each question is answered on its own: the demo does not remember your earlier questions." }),
      h("p", { "data-testid": "privacy-line", text: "Questions are kept for 30 days to improve this demo. Please don't type personal details." }))));
  root.append(band, body);
  queueMicrotask(async () => {
    loadBlocks().catch(() => null); // ahead of the first answer, which shows its quotes as the page prints them
    await Promise.all([loadExamples(), loadManifest().catch(() => null)]);
    const item = state.groups?.flatMap((g) => g.items).find((x) => x.id === wantedExample);
    wantedExample = null;
    // An answer is drawn once. Drawn again just after the page had scrolled to it, iPhone Safari kept what stood below it in place and so left the reader at its end.
    if (item && state.view?.saved?.id !== item.id && !state.busy) await tapExample(item, { linked: true });
    // An answer that is on the page already stays as it is, or a tap on it would be lost; only missing names are worth drawing it again.
    else if (!state.view || !$("#conversation")?.childElementCount || (unnamed && state.manifest)) refreshConversation();
    loadStatus();
    keepLong(); // a long text that was typed before another screen was opened
  });
  refreshConversation();
  renderExamples($("#example-groups", examples)); // the screen is not on the page yet, so the box is handed over (without it, coming back to Ask lost every example)
  refreshComposer();
  return root;
}

async function loadExamples() {
  if (state.groups) return;
  state.examplesFailed = false;
  try {
    const { res, body } = await getJson("/api/examples");
    if (res.ok && body?.groups) state.groups = body.groups;
  } catch {}
  state.examplesFailed = !state.groups;
  renderExamples();
  if (state.examplesFailed && $("#examples")?.open) say(noExamples()); // once for each failure, and not while an answer has folded them away: the box itself is drawn again with the screen, so it has no role of its own
}
const noExamples = () => (navigator.onLine ? MESSAGES.noExamples : MESSAGES.offline);
/** "Try again" in the place of the examples. The button goes while they load, so the keyboard is put on what comes in its place. */
async function examplesAgain(e) {
  const held = document.activeElement === e.currentTarget;
  state.examplesFailed = false; renderExamples();
  await loadExamples();
  if (held && [null, document.body, $("#main")].includes(document.activeElement)) $("#example-groups button")?.focus({ preventScroll: true });
}
/** "DW-400" must never break across two lines: a non-breaking hyphen keeps a model name whole on a narrow chip. */
const nbHyphen = (s) => s.replace(/(?<=[A-Za-z])-(?=\d)/g, "\u2011");
const BADGE_ICON = { "Answered with a source": "check", "Not found in the documents": "help", "Talk to a person": "user" };
function renderExamples(box = $("#example-groups")) {
  if (!box) return;
  if (state.examplesFailed) { box.replaceChildren(h("div", { class: "message error" }, h("p", { text: noExamples() }), h("button", { type: "button", class: "btn", onclick: examplesAgain }, "Try again"))); return; }
  if (!state.groups) { box.replaceChildren(...[0, 1, 2].map(() => h("div", { class: "skeleton", "aria-hidden": "true" }))); return; }
  const groups = [...state.groups].sort((a, b) => GROUP_ORDER.indexOf(a.label) - GROUP_ORDER.indexOf(b.label));
  box.replaceChildren(...groups.map((g) => h("div", { class: "group", role: "group", "aria-label": g.label }, h("h3", {}, icon(BADGE_ICON[g.label], { width: 18, height: 18 }), g.label),
    ...g.items.map((item) => h("div", { class: "example-row" },
      h("button", { type: "button", class: "btn example", "data-testid": "example", "data-group": g.label, disabled: state.busy, onclick: () => tapExample(item) }, nbHyphen(item.question)))))));
}

/** The longest question the server takes (MAX_QUESTION in src/app.ts). */
const MAX_QUESTION = 300;
function composer() {
  const textarea = h("textarea", { id: "q", "data-testid": "question-input", rows: "1", placeholder: PAGE.question, autocomplete: "off", onfocus: () => requestAnimationFrame(() => $("#composer")?.scrollIntoView({ block: "nearest" })), oninput: () => { state.draft = textarea.value; refreshComposer(); keepLong(); }, onkeydown: (e) => {
    // Enter also picks a word from a suggestion keyboard (Japanese, Chinese, Hindi): that one is not a "send". Safari says so by the key code only.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia("(pointer: fine)").matches) { e.preventDefault(); form.requestSubmit(); }
  } });
  textarea.value = state.draft;
  // The box is pinned (sticky) only while an answer is showing, and never because of focus: pinning on focus moved the box between a tap and its release and made taps on Ask miss on WebKit.
  const form = h("form", { class: "composer", id: "composer", onsubmit: (e) => { e.preventDefault(); const q = textarea.value.trim(); if (q && q.length <= MAX_QUESTION) { if (state.busy) warnNow(q); else askLive(q); } else if (q) warnLong(q); else if (!state.busy) textarea.focus(); } },
    h("label", { for: "q", text: "Your question" }),
    h("div", { class: "field-row" }, textarea, h("button", { type: "submit", class: "btn primary", "data-testid": "ask-button", id: "ask-button" }, icon("send"), "Ask")),
    h("p", { class: "unasked", id: "unasked", "data-testid": "unasked", hidden: true }),
    h("div", { class: "composer-row" }, h("span", { "data-testid": "live-left", id: "live-left", role: "status", tabindex: "-1" }), h("span", { class: "chars", id: "chars", role: "status" }), h("span", { class: "check-note", "data-testid": "check-note", id: "check-note", hidden: true, text: MESSAGES.checkFailed })),
    shortSafety({ class: "rest-safety", id: "rest-safety", "data-testid": "rest-safety", hidden: true }),
  );
  return form;
}
/** Is there danger in a text? Calls `use` with the company's line, null for none, or undefined when the check failed or has not replied within three seconds (a late reply still counts). */
const SAFETY_WAIT_MS = 3000;
async function lookForDanger(question, use) {
  const late = setTimeout(use, SAFETY_WAIT_MS);
  const { res, body } = await getJson("/api/safety", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) }).catch(() => ({}));
  clearTimeout(late);
  use(res?.ok && body ? body.safety ?? null : undefined);
}
/** A text that is too long cannot be asked, but a danger in it is: a press on Ask looks for one, and not before, because nothing that is typed leaves the page until then. Its safety line stands for as long as the text is too long. */
let longPress = 0;
function warnLong(text) {
  const press = ++longPress, sent = text.length > 3000 ? `${text.slice(0, 1500)} ${text.slice(-1500)}` : text; // the server reads 10 KB at most
  lookForDanger(sent, (safety) => {
    if (press !== longPress || state.draft.trim().length <= MAX_QUESTION) return;
    state.unchecked = safety === undefined ? state.unchecked ?? "long" : state.unchecked === "long" ? null : state.unchecked;
    showLong(state.longSafety = safety ?? null); showUnchecked();
  });
}
function keepLong() {
  if (state.draft.trim().length <= MAX_QUESTION || resting()) { state.longSafety = null; if (state.unchecked === "long") { state.unchecked = null; refreshComposer(); } }
  showLong(state.longSafety);
}
/** Brings a safety line into view that was just put above what the visitor reads. Twice: the browser keeps the reading place when something is added above it, and may do so after the first time. */
const bringUp = (el) => { const go = () => el?.scrollIntoView({ block: "nearest" }); go(); requestAnimationFrame(() => requestAnimationFrame(go)); };
function showLong(safety) {
  const box = $("#long-safety"), words = safety && safety.text !== state.view?.safety?.text ? safety.text : "";
  if (!box || box.dataset.words === words || (!words && !box.firstChild)) return; // drawn once: a screen reader hears an alert each time it is drawn
  box.dataset.words = words;
  box.replaceChildren(...(words ? [safetyNode(safety)] : []));
  refreshComposer();
  if (words) bringUp(box.firstChild);
}
/** The company's short safety line, above the answer, when nobody could tell whether the text just typed speaks of a danger. Not beside the full line, nor beside the resting box, which has the short one itself. */
function showUnchecked() {
  const box = $("#unchecked");
  if (!box) return;
  const show = !!state.unchecked && !resting() && !state.view?.safety && !$("#long-safety")?.firstChild;
  if (show === !!box.firstChild) return; // drawn once: a screen reader hears an alert each time it is drawn
  box.replaceChildren(...[show && shortSafety({ class: "foot-safety", "data-testid": "unchecked-safety", role: "alert" })].filter(Boolean));
  refreshComposer();
  if (show) bringUp(box.firstChild);
}
// Things scrolled or tabbed to must clear the sticky question box and the top bar: tell the CSS how tall they are (scroll-padding in app.css).
function measureSizes() {
  const root = document.documentElement, c = $("#composer"), t = $(".topbar");
  // A question box taller than 30% of the screen (large text, a short window) stops sticking: it would leave too little room for the answer.
  // Only with enlarged text: when the on-screen keyboard shrinks the window the box must stay in sight, so a short window alone does not count.
  const enlarged = parseFloat(getComputedStyle(root).fontSize) >= 20;
  const tall = enlarged && !!c && c.offsetHeight > window.innerHeight * 0.3;
  root.classList.toggle("composer-tall", tall);
  root.style.setProperty("--composer-h", c && c.classList.contains("pinned") && !tall ? `${c.offsetHeight}px` : "0px");
  const kept = $("#unasked"); // a long question scrolls in the pinned bar: only then a stop for the keyboard
  if (kept) { if (kept.scrollHeight > kept.clientHeight + 1) kept.tabIndex = 0; else kept.removeAttribute("tabindex"); }
  root.style.setProperty("--topbar-h", t && getComputedStyle(t).position === "sticky" ? `${t.offsetHeight}px` : "0px");
}
const sizeWatcher = typeof ResizeObserver === "function" ? new ResizeObserver(measureSizes) : null;
window.addEventListener("resize", measureSizes);
function watchSizes() { sizeWatcher?.disconnect(); for (const el of [$("#composer"), $(".topbar")]) if (el) sizeWatcher.observe(el); measureSizes(); }
/** When live questions come back, in the visitor's own time, and on which day. The server says when; without a word from it, the next 00:00 UTC; null when it says that nobody knows. */
function backAt() {
  if (state.status?.back_at === null) return null;
  const now = new Date(), next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const back = new Date(state.status?.back_at ?? next);
  const nextDay = new Date(now); nextDay.setDate(now.getDate() + 1);
  const other = back > now && back.toDateString() !== now.toDateString(), tomorrow = other && back.toDateString() === nextDay.toDateString();
  return { time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(back), tomorrow, day: tomorrow ? "tomorrow" : other ? `on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(back)}` : "" };
}
const backWords = () => `${backAt().day} at ${backAt().time}`.trim();
/** Why no live question can be asked now, or null: Claude is not offered in the visitor's country, the month's money or the day's questions are used up, or this visitor's five are. One message, under the question box, for both (choice 6). */
function resting() {
  if (state.status?.state === "elsewhere") return "No live questions where you are. Claude, the AI model that answers, is offered only in certain countries.";
  if (state.status?.state === "paused" && state.status.reason === "trouble") { const b = backAt(); return `Live questions are not working just now.${b ? ` They are tried again ${backWords()} your time.` : ""}`; }
  if (state.status?.state === "paused") { const b = backAt(); return !b ? "Live questions are paused for now." : `${b.day && !b.tomorrow ? "This month's" : "Today's"} live questions are used up. They are back ${backWords()} your time.`; }
  if (state.liveLeft === 0) return `You have asked your live questions for today. They are back ${backWords()} your time.`;
  return null;
}
/** The box wakes by itself: while it rests, or when the last check was lost, the status is asked again every minute, and when the visitor comes back to the tab. */
setInterval(() => { if ((resting() || !state.status) && !document.hidden) loadStatus(); }, 60_000);
document.addEventListener("visibilitychange", () => { if (resting() && !document.hidden) loadStatus(); });
function refreshComposer() {
  watchSizes();
  const box = $("#q"), button = $("#ask-button"), chars = $("#chars"), left = $("#live-left");
  if (!box) return;
  const rest = resting(), length = box.value.trim().length, long = length > MAX_QUESTION;
  chars.textContent = box.value && !rest ? `${length} of ${MAX_QUESTION} characters${long ? ". Shorten it to ask." : ""}` : "";
  chars.classList.toggle("long", long);
  button.disabled = !!rest;
  button.setAttribute("aria-disabled", String(state.busy || long)); // still takes a press: a danger typed meanwhile, or in a text that is too long, must not wait (warnNow, warnLong)
  box.disabled = !!rest; // at rest the box is not on the page at all (app.css): one message stands in its place
  box.placeholder = state.view ? "Ask another question" : PAGE.question;
  $("#check-note").hidden = !!rest || describeStatus(state.status).level !== "bad";
  $("#composer").classList.toggle("resting", !!rest);
  const line = rest ? `${rest} The examples still work.` : typeof state.liveLeft === "number" ? `${state.liveLeft} live ${state.liveLeft === 1 ? "question" : "questions"} left today. Examples are free.` : "Live questions are limited each day. Examples are free.";
  if (left.textContent !== line) left.textContent = line; // a screen reader hears it once, not at every check
  for (const b of document.querySelectorAll('[data-testid="example"], [data-testid="ask-live"]')) b.disabled = state.busy;
  for (const b of $$(".ask-live")) b.hidden = !!rest;
  // The short safety line stands on the screen once: beside the box while it rests, under a reply without an answer otherwise, and nowhere while the full safety box is there.
  if ($("#rest-safety")) $("#rest-safety").hidden = !rest || !!state.view?.safety;
  showUnchecked();
  const above = $("#unchecked")?.firstChild;
  for (const p of $$(".foot-safety")) p.hidden = p !== above && (!!rest || !!$("#long-safety")?.firstChild || !!above);
  const unasked = $("#unasked");
  unasked.hidden = !state.unasked;
  unasked.replaceChildren("You asked: ", h("q", { text: state.unasked }));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The reply comes in pieces, one JSON object on each line: the pages found, each point once it is checked, and at the end the whole answer. A server that sends plain JSON is read as before. */
const LINES = "application/x-ndjson";
async function askServer(question, onPiece, signal) {
  const res = await fetch("/api/ask", { method: "POST", signal, headers: { "content-type": "application/json", accept: `${LINES}, application/json` }, body: JSON.stringify({ question, session_id: sessionId(), live: true }) }).catch((e) => { throw Object.assign(e, { unsent: true }); });
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes(LINES)) return { ok: res.ok, status: res.status, body: type.includes("json") ? await res.json().catch(() => null) : null };
  const reader = res.body.getReader(), decoder = new TextDecoder();
  for (let rest = ""; ;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("the reply ended early");
    rest += decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const piece = JSON.parse(line);
      if (piece.event === "end") return { ok: piece.http < 400, status: piece.http, body: piece.body };
      onPiece(piece);
    }
  }
}
/** What the visitor reads while the answer is made. Each line follows something that happened, never a clock. */
function stepWords(v) {
  const n = v.pages?.length ?? 0;
  if (v.again) return "Looking once more in the documents…";
  if (v.parts.length > 0) return "Checking the next point…";
  return n > 0 ? `Found ${n} ${n === 1 ? "page" : "pages"}. Writing the answer and checking it…` : "Searching the documents…";
}
/** The pages found, one line for each document: "Price list 2026, pages 1 and 2". */
function pagesByDocument(pages) {
  const by = new Map();
  for (const p of pages) by.set(p.doc_id, [...(by.get(p.doc_id) ?? []), p.page]);
  return [...by].map(([doc, list]) => { const all = [...new Set(list)].sort((x, y) => x - y); return `${docTitle(doc)}, ${all.length === 1 ? "page" : "pages"}\u00a0${all.length === 1 ? all[0] : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`}`; });
}
/** The server gives a question up after 30 seconds in the demo and after 50 by its own default (QUESTION_TIMEOUT_MS); a reply that has not ended well after that never will. */
const LONGEST_WAIT_MS = 60_000;
/** The safety line of a danger that was typed while another answer was being made. It stays above that answer, whatever becomes of it. */
let urgent = null;
function warnNow(question) {
  const during = state.asked;
  lookForDanger(question, (safety) => {
    if (during !== state.asked) return; // another question was asked meanwhile
    if (safety === undefined) { state.unchecked = "typed"; state.uncheckedText = question; }
    else if (state.uncheckedText === question) state.unchecked = null; // its own late reply; a reply about another text says nothing about this one
    if (!safety || !state.view) return showUnchecked();
    if (state.busy) urgent = safety;
    state.view = { ...state.view, safety };
    refreshConversation(); refreshComposer();
    bringUp($("#conversation [data-testid=safety]"));
  });
}
async function askLive(question) {
  if (state.busy || resting()) return;
  const before = state.view;
  let refused = false, read = false; // `read`: points are on the page, so the visitor may be reading and the page is theirs to scroll
  state.busy = true; state.lastQuestion = question; state.unasked = ""; state.unchecked = null; state.asked = (state.asked ?? 0) + 1; growing = null; urgent = null; newAnnouncements();
  state.view = { kind: "working", question, parts: [] };
  // The question stands above the answer from now on, so it leaves the box; it comes back when no answer came.
  const inBox = (text) => { state.draft = text; const q = $("#q"); if (q) q.value = text; };
  const giveBack = () => { if (!state.draft.trim()) inBox(question); }; // never over something typed meanwhile
  if (state.draft.trim() === question) inBox("");
  refreshConversation(); refreshComposer(); scrollToAnswer();
  // The company's safety line does not wait for the answer: the server's word list knows it at once, and whatever happens to the answer it stays (choice 4).
  let safety = null;
  getJson("/api/safety", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) }).then(({ res, body }) => {
    if (!res.ok || !body?.safety) return;
    safety = body.safety;
    if (state.view?.question === question && !state.view.safety && state.view.kind !== "answer") { state.view = { ...state.view, safety }; refreshConversation(); if (!read) scrollToAnswer(); }
  }).catch(() => {});
  const working = () => state.view?.kind === "working" && state.view.question === question;
  const onPiece = (piece) => {
    if (!working()) return;
    const v = state.view;
    if (piece.event === "pages") Object.assign(v, { pages: piece.pages ?? [], byWords: !!piece.by_words, request: piece.request_id ?? null });
    if (piece.event === "searching") v.again = true;
    if (piece.event === "lost") { v.again = false; v.lost = piece.what; }
    if (piece.event === "point") { v.again = false; v.parts.push(piece.part); read = true; }
    showWorking(v);
  };
  const stop = new AbortController();
  let timer;
  const tooLong = new Promise((_, fail) => { timer = setTimeout(() => { fail(new Error("no reply in time")); stop.abort(); }, LONGEST_WAIT_MS); });
  try {
    const { ok, status, body } = await Promise.race([askServer(question, onPiece, stop.signal), tooLong]);
    answersIn++;
    if (typeof body?.live_left === "number") state.liveLeft = body.live_left;
    const shown = working() ? state.view.parts : [];
    if (urgent) safety = urgent;
    if (ok && body?.status === "greeting") state.view = { kind: "answer", question, status: body.status, parts: [], message: body.message, nearest: [], saved: null, safety };
    else if (ok && body?.status) {
      state.misses = body.status === "not_in_documents" || body.status === "unchecked" ? state.misses + 1 : 0;
      state.offer = state.misses >= 2;
      state.view = { kind: "answer", question, status: body.status, parts: body.parts ?? [], reason: body.reason ?? null, message: body.message ?? null, dropped: body.dropped ?? 0, partial: !!body.partial, lost: body.lost ?? null, left: body.left ?? [], short: !!body.short, nearest: body.nearest ?? [], safety: urgent ?? body.safety ?? safety, passed: body.handed_off !== false, byWords: !!body.by_words, saved: null, model: body.model ?? null, request: body.request_id ?? null };
    } else if (shown.length > 0) state.view = { ...cutShort(state.view), safety: urgent ?? body?.safety ?? safety };
    else if (body?.back_at || body?.paused || body?.elsewhere) {
      // Used up, for today or for this visitor, or not offered here: the box rests with its one message, and what was on the screen stays. After a danger word the company's safety line stays too.
      const line = urgent ?? body.safety ?? safety;
      state.status = { ...state.status, back_at: body.back_at, ...(body.elsewhere ? { state: "elsewhere" } : body.paused ? { state: "paused", reason: body.reason } : {}) };
      state.view = line ? { kind: "message", variant: "limit", message: null, question, safety: line } : before?.kind === "answer" ? before : null;
      refused = !line; giveBack();
      if (!line && state.draft.trim() !== question) state.unasked = question; // the box holds something else, so the question stands above the message
      if (!state.view) { state.exFolded = false; $("#examples")?.setAttribute("open", ""); } // the message says that the examples still work
      loadStatus();
    } else {
      giveBack();
      state.view = status === 429 || status === 503 ? { kind: "message", variant: "limit", message: body?.message ?? MESSAGES.error, retry: !!body?.busy, question, safety }
        : body?.refused ? { kind: "message", variant: "refused", message: MESSAGES.refused, retry: false, question, safety }
        : { kind: "message", variant: "error", message: body?.message ?? MESSAGES.error, retry: true, question, safety };
    }
  } catch (e) {
    const shown = working() ? state.view.parts : [], offline = e?.unsent || !navigator.onLine;
    if (urgent) safety = urgent;
    if (shown.length > 0) { state.view = { ...cutShort(state.view), safety }; loadStatus(); }
    else { giveBack(); state.view = { kind: "message", variant: offline ? "offline" : "error", message: offline ? MESSAGES.offline : MESSAGES.error, retry: true, unanswered: question, question, safety }; }
  } finally { clearTimeout(timer); state.busy = false; }
  refreshConversation(); refreshComposer();
  if (state.view !== before) announceReply();
  // Nothing was answered, so the step made for the answer goes again: the first Back leaves nothing to see otherwise.
  if (refused && !state.view && history.state?.answer) history.back();
  if (refused) { const left = $("#live-left"); left.focus({ preventScroll: true }); left.scrollIntoView({ block: "nearest" }); return; }
  // At the end of an answer whose points were arriving the page stays where the reader put it. A reply that replaced them (a hand-off, a held answer) is brought into view.
  if (!(read && state.view?.kind === "answer" && state.view.status === "answered")) scrollToAnswer();
  keepFocus();
}
/** The reply broke off after its first points: they were checked, so they stay, and the answer says that the rest is missing. */
const cutShort = ({ question, parts, lost, request }) => ({ kind: "answer", question, status: "answered", parts, lost, cut: true, dropped: 0, nearest: [], saved: null, model: null, request: request ?? null });

/** `linked`: opened by its address, not by a tap. A hand-off example then adds its card to the inbox once per tab, not at every reload. */
async function tapExample(item, { linked = false } = {}) {
  if (state.busy) return;
  const saved = item.saved;
  if (!state.blocks && saved.parts?.length) { state.busy = true; refreshComposer(); await pagesText(); state.busy = false; }
  const sentKey = `sent:${item.id}`;
  let sent = false;
  try { sent = linked && sessionStorage.getItem(sentKey) === "1"; } catch {}
  if (saved.status === "handoff" && !sent) {
    state.busy = true; refreshComposer();
    try {
      const { res, body } = await getJson("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sessionId(), example_id: item.id }) });
      if (!res.ok) throw Object.assign(new Error("handoff"), res.status === 429 && body?.message ? { limit: body.message } : {});
    } catch (e) {
      state.busy = false;
      state.view = e.limit ? { kind: "message", variant: "limit", message: e.limit, retry: false } : { kind: "message", variant: navigator.onLine ? "error" : "offline", message: navigator.onLine ? MESSAGES.error : MESSAGES.offline, retry: false };
      refreshConversation(); refreshComposer(); keepFocus();
      return;
    }
    state.busy = false;
    try { sessionStorage.setItem(sentKey, "1"); } catch {}
  }
  if (linked) history.replaceState({ ...(history.state ?? {}), answer: true }, "");
  state.view = { kind: "answer", question: item.question, status: saved.status, parts: saved.parts, message: saved.message ?? null, nearest: saved.nearest ?? [], saved: { id: item.id, model: saved.model, date: saved.release_date } };
  state.offer = false;
  newAnnouncements(); refreshConversation(); refreshComposer(); scrollToAnswer(); announceReply(); keepFocus();
}

/** "Talk to a person" under an answer: the answer goes with the question (the server adds its own copy, found by the request or the example). */
async function handOffTyped(question, { request = null, example = null } = {}) {
  await handOff(question, { question, ...(request ? { request_id: request } : {}), ...(example ? { example_id: example } : {}) });
}
const acceptOffer = () => handOff(state.lastQuestion, {});
async function handOff(question, more) {
  if (state.busy) return;
  const before = state.view, again = () => handOff(question, more);
  let failed = null;
  state.busy = true; refreshComposer();
  try {
    const { res, body } = await getJson("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sessionId(), ...more }) });
    if (res.ok) {
      state.misses = 0; state.offer = false;
      state.view = { kind: "answer", question, status: "handoff", parts: [], message: body?.message ?? null, saved: null };
    } else failed = { kind: "message", variant: res.status === 429 ? "limit" : "error", message: body?.message ?? MESSAGES.error, again: res.status === 429 ? null : again };
  } catch { failed = { kind: "message", variant: "offline", message: MESSAGES.offline, again }; }
  state.busy = false;
  // The answer and its sources stay when nobody could be told; the message stands beside the button that was pressed.
  if (failed) state.view = { ...before, failed };
  else newAnnouncements();
  refreshConversation(); refreshComposer();
  const box = failed && $("#conversation .message");
  if (box) { box.scrollIntoView({ block: "nearest" }); box.focus({ preventScroll: true }); return; }
  scrollToAnswer(); announceReply(); keepFocus();
}

/** Keyboard focus must not fall to the page when the button that was pressed is disabled while a question runs. */
function keepFocus() {
  const a = document.activeElement;
  const folded = a?.closest("details:not([open])") && !a.closest("summary"); // Safari leaves the focus on an example that has just been folded away
  // A box that has just been put to rest hides the button that was pressed, and the browser has not yet taken the focus from it.
  // WebKit gives a clicked button no focus and puts it on the screen around it (#main), which is as lost as the page.
  if (a && a !== document.body && a.id !== "main" && !a.disabled && !folded && a.checkVisibility?.() !== false) return;
  ($('[data-testid="answer"]') ?? $("#conversation .message") ?? $("#conversation [data-testid=safety]"))?.focus({ preventScroll: true });
}
function scrollToAnswer() {
  const el = $('[data-testid="answer"]') ?? $("#conversation > *");
  if (!el) return;
  const r = { top: el.getBoundingClientRect().top, bottom: ($(".answer-text", el) ?? el).getBoundingClientRect().bottom }, room = window.innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--composer-h")) || 0);
  // Bring the answer to the top of the free space when it starts above the screen or does not fit above the question box.
  if (r.top < 0 || r.bottom > room) el.scrollIntoView({ block: "start" });
}

/** The question box lives in the band while nothing is answered, and moves to the end of the screen (pinned there) once an answer shows. */
function placeComposer() {
  const c = $("#composer"), root = $("#ask-root"), band = $("#band-wrap");
  if (!c || !root || !band) return;
  const answering = !!state.view;
  if (answering && c.parentElement !== root) root.append(c);
  else if (!answering && c.parentElement !== band) band.append(c);
  c.classList.toggle("pinned", answering);
  $(".band")?.classList.toggle("compact", answering);
}
function refreshConversation() {
  const box = $("#conversation");
  if (!box) return keepAnswer(); // another screen is open: a reload there must not lose the answer
  const v = state.view;
  unnamed = false;
  // The new view takes the finished points out of the old one while it is being built. The room is held meanwhile, or the page shortens for a moment and moves the reader (iPhone Safari).
  box.style.setProperty("min-height", `${box.offsetHeight}px`);
  box.replaceChildren(...(v ? [viewNode(v)] : []));
  box.style.removeProperty("min-height");
  placeComposer();
  const ex = $("#examples");
  if (ex && v && !state.exFolded) {
    state.exFolded = true;
    // Folding hides the button that was just pressed: hand its focus to the answer now, not after the browser has dropped it to the page (WebKit does).
    const hadFocus = ex.contains(document.activeElement);
    ex.open = false;
    if (hadFocus) $('[data-testid="answer"]')?.focus({ preventScroll: true });
  } // fold once, when the first answer appears; the visitor's own choice after that is kept
  measureSizes();
  answerStep(); keepAnswer(); syncAddress();
}
const askedRow = (question, ...more) => h("div", { class: "asked-row" }, h("p", { class: "asked" }, "You asked: ", h("q", { text: question })), ...more);
function messageNode(v, foot = !v.safety) {
  const testid = v.variant === "limit" ? "limit-message" : v.variant === "reloaded" ? "reload-note" : v.variant === "offline" ? "offline-message" : "error-message";
  return h("div", { class: `message${v.variant === "error" || v.variant === "offline" ? " error" : ""}`, "data-testid": testid, role: "alert", tabindex: "-1" }, h("p", { text: v.message }),
    v.retry || v.again ? h("button", { type: "button", class: "btn", "data-testid": "retry", onclick: v.again ?? (() => askLive(v.question ?? state.lastQuestion)) }, "Try again") : null,
    foot ? footSafety() : null);
}
function viewNode(v) {
  if (v.kind === "working") return workingNode(v);
  if (v.kind === "message") {
    const box = v.message && messageNode(v);
    return h("div", { class: "answer" }, v.question && v.variant !== "reloaded" ? askedRow(v.question, v.safety && h("span", { class: "badge", "data-testid": "answer-status", "data-status": "handoff" }, icon(SAFETY_FIRST.icon, { width: 15, height: 15 }), SAFETY_FIRST.label)) : null, v.safety && safetyNode(v.safety), box || null);
  }
  return answerNode(v);
}

/** A sum as the server writes it ("50% of $119 = $59.50"): it stays in one piece where the line can hold it, with the mark that follows it. */
const AMOUNT = String.raw`(?:(?:US|S)?\$)?\d+(?:[.,]\d+)*%?`;
const SUM = new RegExp(String.raw`(${AMOUNT}(?:\s*(?:[+\u2212×x*÷/-]|of)\s*${AMOUNT})+\s*=\s*${AMOUNT})`);
const withSums = (words) => words.split(new RegExp(`(${SUM.source.slice(1, -1)}[.,;:!?]*)`, "g")).map((t, i) => (i % 2 ? h("span", { class: "sum", text: t }) : t)).filter((t) => t !== "");

/** Words for a screen reader only. `said` counts the points of the question on screen that have been announced. */
let said = 0, saidLost = false;
const say = (words) => { if (words) $("#announce")?.append(h("p", { text: words })); };
const counted = (n, thing) => `${n} ${thing}${n === 1 ? "" : "s"}`;
function sayLost(v) { if (v.lost && !saidLost) { saidLost = true; say(lostWords(v.lost)); } }
function newAnnouncements() { said = 0; saidLost = false; $("#announce")?.replaceChildren(); }
function sayPoints(parts) { for (const p of parts.slice(said)) say(p.text); said = Math.max(said, parts.length); }
/** A reply has arrived: its points that were not said yet, then only how much there is. A danger or an error box speaks for itself (role="alert"). */
function announceReply() {
  const v = state.view, a = $('[data-testid="answer"]');
  if (v?.kind !== "answer" || !a) return;
  if (v.status !== "answered") { say($(".notice p, .notice h2", a)?.textContent); return; }
  sayLost(v); sayPoints(v.parts);
  say(`${$(".left-out span", a)?.textContent ?? "Answer complete:"} ${counted(v.parts.length, "point")}, ${counted($$(".source", a).length, "source")}.`);
}

/** The answer that is being written: its points stay on the page as they are when the rest arrives, so nothing the visitor is reading is drawn again. */
let growing = null;
function workingNode(v) {
  const points = pointList(), steps = h("div", { class: "steps", "data-testid": "step-text", role: "status" }), found = h("ul", { class: "pages-found", "data-testid": "pages-found" });
  const root = h("div", { class: "answer working" }, askedRow(v.question, h("span", { class: "badge waiting", "aria-hidden": "true" })), v.safety && safetyNode(v.safety), h("div", { class: "answer-layout" }, points.text, points.sources));
  points.text.append(steps, found);
  growing = { question: v.question, points, steps, found, root };
  showWorking(v);
  return root;
}
function showWorking(v) {
  if (growing?.question !== v.question) return;
  const { points, steps, found } = growing;
  putLost(points.text, v);
  for (const part of v.parts.slice(points.parts.length)) points.add(part, steps);
  sayLost(v); sayPoints(v.parts);
  const words = stepWords(v);
  if (!steps.firstChild) steps.append(h("span", { class: "dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", {}, h("span", { class: "step-words" }), h("span", { class: "step-time", text: "Usually under 10 seconds." }), h("span", { class: "step-sources", text: "Sources come when it is complete." })));
  if ($(".step-words", steps).textContent !== words) $(".step-words", steps).textContent = words;
  $(".step-time", steps).hidden = v.parts.length > 0;
  $(".step-sources", steps).hidden = v.parts.length === 0;
  found.hidden = !v.pages?.length || v.parts.length > 0;
  if (!found.hidden && !found.firstChild) found.append(...pagesByDocument(v.pages).map((t) => h("li", { text: t })));
  measureSizes(); keepAnswer();
}
/** A quote as it is compared: a sentence cited twice may differ in its spacing, its capitals, a hyphen at a line end or its last mark. */
const sameWords = (q) => q.toLowerCase().replace(/(?<=\S)-\s+/g, "-").replace(/\s+/g, " ").trim().replace(/[.,;:!?]+$/, "");
const holds = (all, part) => { const i = all.indexOf(part); return i >= 0 && !/\w/.test(all[i - 1] ?? "") && !/\w/.test(all[i + part.length] ?? ""); };
/** The line above the first point, once. */
function putLost(text, v) { if (v.lost && !$(".lost", text)) text.prepend(h("p", { class: "lost", "data-testid": "lost" }, icon("help", { width: 18, height: 18 }), h("span", { text: lostWords(v.lost) }))); }
/** The points of an answer and the sources they rest on, added one at a time. The same source has the same number throughout. */
function pointList() {
  const sources = [], parts = [], items = [];
  const text = h("div", { class: "answer-text" }), box = h("section", { class: "sources", hidden: true }, h("h2", { text: "Sources" }));
  let slip = null; // the slip being filled: a new one for each change of document, so the list reads in the order of its numbers
  const sourceItem = (s, n) => {
    const quote = h("blockquote", { class: `source-quote${/^[a-z]/.test(s.quote) ? " mid" : ""}`, "data-testid": "source-quote", "data-doc": String(s.doc_id), "data-page": String(s.page) }, h("span", { class: "qcell", text: s.quote }));
    const li = h("li", { class: "source", "data-testid": "source", "data-key": sourceKey(s), "data-doc": String(s.doc_id), "data-page": String(s.page), "data-active": "false" },
      h("span", { class: "source-n", "aria-hidden": "true", text: String(n) }), quote,
      h("a", { class: "source-link", "data-testid": "source-link", "data-from": "ask", "aria-label": `Open page ${s.page} of ${docTitle(s.doc_id)}, source ${n}`, href: pageHref(s.doc_id, s.page, s.quote) }, `Page ${s.page}`));
    fillQuote(quote);
    return li;
  };
  const addSource = (s) => {
    const n = sources.push(s), old = !!docById(s.doc_id)?.superseded_by;
    if (slip?.doc !== s.doc_id) {
      slip = { doc: s.doc_id, list: h("ol") };
      box.append(h("div", { class: `slip${old ? " old" : ""}` }, h("div", { class: "slip-head" }, h("h3", { "data-testid": "source-doc", text: docTitle(s.doc_id) }), versionTag(s.doc_id)), slip.list));
    }
    items.push(sourceItem(s, n));
    slip.list.append(items[n - 1]);
    box.hidden = false;
    return n;
  };
  /** One line of one page is listed once, under one number, however much of it each point quotes; the longest of the quotes is shown. */
  const numberOf = (c) => {
    const words = sameWords(c.quote);
    const i = sources.findIndex((s) => s.doc_id === c.doc_id && s.page === c.page && (holds(sameWords(s.quote), words) || holds(words, sameWords(s.quote))));
    if (i < 0) return addSource(c);
    if (words.length > sameWords(sources[i].quote).length) {
      sources[i] = c;
      const li = sourceItem(c, i + 1);
      items[i].replaceWith(li);
      items[i] = li;
    }
    return i + 1;
  };
  const add = (part, before = null) => {
    parts.push(part);
    const marks = [...new Set((part.citations ?? []).map(numberOf))]
      .map((n) => h("button", { type: "button", class: "cite-mark", "data-testid": "cite-mark", "aria-label": `Show source ${n}`, onclick: () => showSource(sources[n - 1]), text: String(n) }));
    // The numbers stay with the last word, so none of them stands alone on a line (a very long last word is left to break as it can). Where a line cannot hold them all, only the first one is held to the word (app.css).
    const sumLast = new RegExp(`^([\\s\\S]*?)(${SUM.source})([.,;:!?]*)\\s*$`).exec(part.text); // a sum that ends the point is its "last word"
    let [, start, last] = /^([\s\S]*?)(\S*)\s*$/.exec(part.text), whole = last.length > 0 && last.length <= 20, end = [last];
    if (sumLast) { start = sumLast[1]; end = [h("span", { class: "sum", text: sumLast[2] }), sumLast.at(-1)]; whole = true; }
    text.insertBefore(h("p", { class: "point" }, ...withSums(whole ? start : part.text), whole ? h("span", { class: "keep" }, h("span", { class: "keep-first" }, ...end, marks[0]), ...marks.slice(1)) : marks), before);
    if (part.sums?.length) text.insertBefore(h("p", { class: "worked-out", "data-testid": "worked-out" }, ...withSums(`Worked out: ${part.sums.join("; ")}`)), before);
  };
  return { text, sources: box, parts, add };
}

/** The company's own short safety line (config/company.json). No list of words can know every danger, so it stands wherever there is no answer to give (choice 7) and beside the resting box, where nobody can type (choice 3). */
const shortSafety = (attrs) => (PAGE.safety ? h("p", attrs, PAGE.safety, PAGE.safetyHref ? " " : null, PAGE.safetyHref ? h("a", { href: PAGE.safetyHref, "data-from": "ask", text: PAGE.safetySource.replace(/page (\d+)$/, "page\u00a0$1") }) : null) : null);
const footSafety = () => shortSafety({ class: "foot-safety", "data-testid": "foot-safety", hidden: !!resting() });

const LAPTOP = matchMedia("(min-width: 60em)");
LAPTOP.addEventListener("change", () => { if (state.view?.saved) refreshConversation(); });

/** The source card the visitor is looking at (a tapped [n] chip, or the page that is open) is marked active. */
const sourceKey = (s) => `${s.doc_id}:${s.page}:${s.quote}`;
function applyActive() { for (const el of $$(".source")) { const on = !!state.activeSource && el.dataset.key === state.activeSource; el.dataset.active = String(on); if (on) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); } }
function showSource(s) {
  state.activeSource = sourceKey(s);
  applyActive();
  const card = $$(".source").find((el) => el.dataset.key === state.activeSource);
  card?.closest(".sources").classList.add("asked-for"); // on a phone the sources wait for the whole answer, unless one is asked for by its number
  card?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function answerNode(v) {
  const rest = Math.max(0, v.dropped - (v.lost ? 1 : 0) - (v.left ?? []).filter((l) => twin(v, l)).length); // the lost main point has its own line
  const gap = v.status === "answered" && (rest > 0 || v.partial || v.short || v.cut), danger = v.status === "handoff" && v.reason === "danger" && v.safety;
  const hello = v.status === "greeting";
  const { label, icon: statusIcon } = danger ? SAFETY_FIRST : v.lost ? NOT_CONFIRMED : gap ? PARTLY : STATUS[v.status] ?? STATUS.unchecked;
  const article = h("article", { class: "answer", "data-testid": "answer", "aria-label": "Answer", tabindex: "-1" },
    askedRow(v.question, !hello && h("span", { class: `badge${gap || v.lost ? " partly" : ""}`, "data-testid": "answer-status", "data-status": v.status }, icon(statusIcon, { width: 15, height: 15 }), label)));
  if (v.safety) article.append(safetyNode(v.safety, danger ? told(v) : null));
  if (v.status === "answered") {
    // The points that are on the page already are kept as they are; only what is new is added.
    const same = growing?.question === v.question && growing.points.parts.every((p, i) => p.text === v.parts[i]?.text), points = same ? growing.points : pointList();
    if (same) { growing.steps.remove(); growing.found.remove(); }
    putLost(points.text, v);
    for (const part of v.parts.slice(points.parts.length)) points.add(part);
    const { text } = points;
    if (gap) text.append(h("div", { class: "left-out", "data-testid": "left-out" }, icon("help", { width: 18, height: 18 }), h("div", {}, h("span", { text: v.cut ? MESSAGES.cut : rest > 0
      ? leftWords(v, rest) : v.partial ? "The pages I found don't cover all of your question." : "This is the short version. Ask about one part to get more." }),
      v.cut ? h("button", { type: "button", class: "btn", "data-testid": "retry", onclick: () => askLive(v.question) }, "Try again") : null)));
    const aside = h("aside", { class: "handoff-aside", "data-testid": "handoff-aside", "aria-label": "Not what you needed?" },
      h("h2", { text: "Not what you needed?" }),
      h("p", { text: "Pass your question and this answer to the support team." }),
      h("button", { type: "button", class: "btn", onclick: () => handOffTyped(v.question, { request: v.request, example: v.saved?.id }) }, "Talk to a person"), v.failed && messageNode(v.failed, false));
    article.append(h("div", { class: "answer-layout" }, text, points.sources, aside));
  } else if (v.status === "not_in_documents" || v.status === "unchecked") {
    const held = v.status === "unchecked", offer = !held && state.offer;
    article.append(h("div", { class: "notice", "data-testid": held ? "held-back" : "not-in-docs" },
      h("p", {}, h("strong", { text: held ? MESSAGES.held : MESSAGES.notFound })),
      h("p", { "data-testid": offer ? "offer-person" : null, text: offer ? `That is ${state.misses > 2 ? state.misses : "two"} questions in a row without an answer. Would you like me to pass this one to a person?` : held ? MESSAGES.heldNext : MESSAGES.notFoundNext }),
      v.nearest?.length ? h("div", { class: "nearest", "data-testid": "nearest" }, h("h2", { text: held ? "The pages" : "Nearest pages" }), h("ul", {}, ...v.nearest.map((n) => h("li", {}, h("a", { href: pageHref(n.doc_id, n.page), "data-from": "ask", text: `${docTitle(n.doc_id)}, page\u00a0${n.page}` }), h("span", { class: "near-line", "data-testid": "near-line", "data-doc": String(n.doc_id), "data-page": String(n.page), hidden: true }))))) : null,
      offer ? h("button", { type: "button", class: "btn primary", "data-testid": "offer-accept", onclick: acceptOffer }, "Yes, pass it to a person") : h("button", { type: "button", class: "btn", onclick: () => handOffTyped(v.question, { request: v.request, example: v.saved?.id }) }, "Talk to a person")), v.failed ? messageNode(v.failed, false) : "");
  } else if (hello) article.append(h("div", { class: "notice", "data-testid": "greeting" }, h("p", { text: v.message })));
  else if (v.status === "handoff" && !danger) {
    article.append(h("div", { class: "notice handoff", "data-testid": "handoff-card" },
      h("h2", { text: v.message ?? MESSAGES.handoffLine }), MESSAGES.demoLine ? h("p", { text: MESSAGES.demoLine }) : null, inboxLink()));
  }
  if (v.status !== "answered" && !v.safety) article.append(footSafety() ?? "");
  // On a laptop a saved example has "Ask this live" at the end of the question's row, in sight however long the answer is; its note, and elsewhere the button too, come after the answer.
  const atEnd = (node) => ($(".answer-layout", article) ?? article).append(node);
  if (v.saved) {
    // Plain words. A release date and model are named only once a release run has written them: until then the answers are written by hand for the demo (model "saved-answer"), and saying they were saved from a release or produced by the pipeline would not be true.
    const fromRelease = v.saved.model !== "saved-answer";
    const line = h("div", { class: "saved-line" }, h("p", { class: "saved-note", "data-testid": "saved-note", text: fromRelease ? `Saved example, answered by ${SAVED_MODEL_NAMES[v.saved.model] ?? v.saved.model} on ${utcDay(v.saved.date)}.` : v.status === "handoff" ? "This reply is fixed text; the AI model is not asked." : (v.status === "answered" ? "Example answer written for this demo. Its quotes are checked against the pages." : "Example answer written for this demo.") }),
      h("button", { type: "button", class: "btn ask-live", "data-testid": "ask-live", disabled: state.busy, hidden: !!resting(), onclick: () => askLive(v.question) }, typeof state.liveLeft === "number" ? `Ask this live (uses 1 of your ${state.liveLeft})` : "Ask this live"));
    if (LAPTOP.matches) $(".asked-row", article).append($(".ask-live", line));
    atEnd(line);
  }
  // The examples name the model that wrote them, so a typed answer does too (review finding 26), and says when its pages were found by words alone.
  else if (v.model && v.status !== "handoff") ($(".answer-layout", article) ?? article).append(h("div", { class: "saved-line" }, h("p", { class: "saved-note", "data-testid": "live-note", text: `${v.status === "answered" ? "Answered live by" : "Live reply from"} ${modelName(v.model)}${v.byWords ? ", from pages found by keywords alone" : ""}.` })));
  growing = null;
  if (v.nearest?.length) fillNearest(article, v.question);
  return article;
}
const inboxLink = () => h("a", { class: "btn", href: "/inbox" }, icon("inbox", { width: 18, height: 18 }), "See it in the Staff inbox (demo)");
/** Who was told of a danger, inside the safety box: one box, one instruction (D4). `passed` is false only when the card could not be stored: then nothing says that it was passed on. */
function told(v) {
  const passed = v.passed !== false;
  return h("div", { class: "told", "data-testid": "handoff-card" }, h("p", { text: passed || PAGE.madeUp ? MESSAGES.dangerPassed : "I could not pass this to the support team." }), passed && inboxLink());
}
/** Why each page is shown: its line that shares most with the question. */
async function fillNearest(root, question) {
  try {
    const pages = await loadBlocks();
    for (const el of $$(".near-line", root)) { const cells = nearLine((pages[el.dataset.doc] ?? [])[Number(el.dataset.page) - 1] ?? [], question, pages); if (cells) { el.replaceChildren(cellLine(cells)); el.hidden = false; } }
  } catch { /* the links stand without their lines */ }
}
/** The document's own tag ("For 2025 repairs"), or "Current" or "Replaced"; nothing for a document that names no version, because then nobody has said that it still holds. */
function versionTag(id) {
  const d = docById(id), old = !!d?.superseded_by;
  return d && !old && !d.version && !d.tag ? null : h("span", { class: `tag${d?.tag ? " case" : old ? " replaced" : ""}`, text: d?.tag ?? (old ? "Replaced" : "Current") });
}
/** Danger comes first: the company's own safety line (choice 4), with a link when it stands on a page. */
function safetyNode(s, after = null) {
  return h("div", { class: "safety", "data-testid": "safety", role: "alert", tabindex: "-1" }, h("h2", { text: "First, get safe" }), h("p", { text: s.text }), s.also ? h("p", { lang: s.also.lang, "data-testid": "safety-also", text: s.also.text }) : null,
    s.doc_id ? h("a", { href: pageHref(s.doc_id, s.page, s.text), "data-from": "ask" }, `${docTitle(s.doc_id)}, page\u00a0${s.page}`) : null, after);
}
/** One printed line: a sentence, or the cells of a table row, each in its own place. */
const cellLine = (cells) => h("span", { class: `qline${cells.length > 1 ? " cells" : ""}` }, ...cells.flatMap((c, i) => [i > 0 ? " " : "", h("span", { class: "qcell", text: c })]));
/** A quote from a table is shown as the page prints it: one line for each row, one box for each cell, not a word or a sign added. It is drawn once: when the pages' text is not here yet the quote stays as given, because one that grew later moved the buttons under it away from a finger. */
function fillQuote(q) {
  const blocks = (state.blocks?.[q.dataset.doc] ?? [])[Number(q.dataset.page) - 1], lines = blocks ? quoteLines(blocks, q.textContent) : null;
  if (lines?.length) q.replaceChildren(...lines.map(cellLine));
}
/** A saved example is there at once, so it waits a moment for the pages' text; a typed answer takes longer than that by itself. */
const pagesText = () => Promise.race([loadBlocks().catch(() => null), wait(1_500)]);
/** One day for everyone: the UTC day, as "17 December 2026". */
const utcDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d); };
const utcTime = (iso) => `${utcDay(iso)}, ${String(iso).slice(11, 16)} UTC`;
/** The document whose page is open beside the list is marked there: the row's ground and the word "Open". */
function markOpenDoc() {
  const id = parseRoute(location.pathname).pv?.doc;
  for (const row of $$(".documents .doc-row")) { if (id && row.getAttribute("href") === `/documents/${id}/1`) row.setAttribute("aria-current", "page"); else row.removeAttribute("aria-current"); }
}
/** The label a saved answer shows for the model that wrote it: the working model in plain words (the adapter's own label never reaches a visitor). */
const SAVED_MODEL_NAMES = { "claude-code:sonnet": "Claude Sonnet 5.5", "claude-code:claude-sonnet-5-6": "Claude Sonnet 5.6" };
const pageHref = (doc, page, quote) => `/documents/${doc}/${page}${quote ? `?hl=${encodeURIComponent(quote)}` : ""}`;

// ---------------------------------------------------------------- Documents
const STAFF_NOTE = "This demo answers from these too, so that you can try them. For a real client, customers and staff get separate assistants, and staff papers are never in the customers' one.";
async function documentsScreen() {
  const root = h("div", { class: "documents" }, head("documents", "Documents"));
  const box = h("div", { class: "doc-groups" }, h("div", { class: "skeleton", "aria-hidden": "true" }));
  root.append(box);
  try {
    const docs = await loadManifest();
    const row = (d) => h("li", {}, h("a", { class: "doc-row", href: `/documents/${d.id}/1`, "data-testid": "doc-row" },
      h("span", { class: "doc-title" }, d.title, d.superseded_by || d.tag ? versionTag(d.id) : null),
      h("span", { class: "doc-meta", text: d.superseded_by ? `Newer: ${docTitle(d.superseded_by).replace(/^.*, /, "")}` : d.version ? "Current" : "" }),
      h("span", { class: "doc-pages" }, h("span", { class: "open-word", text: "Open" }), `${d.pages} ${d.pages === 1 ? "page" : "pages"}`, icon("right", { width: 16, height: 16, class: "chev" }))));
    box.replaceChildren(...[["customers", "For customers"], ["staff", "For staff"]].map(([a, t]) => { const g = docs.filter((d) => d.audience === a); return g.length > 0 && h("section", {}, h("h2", { text: `${t} (${g.length})` }), a === "staff" ? h("p", { class: "muted", "data-testid": "staff-note", text: STAFF_NOTE }) : null, h("ul", { class: "doc-list" }, ...g.map(row))); }).filter(Boolean));
    queueMicrotask(markOpenDoc);
  } catch { box.replaceChildren(h("div", { class: "message error", "data-testid": "error-message", text: MESSAGES.error })); }
  return root;
}

// ---------------------------------------------------------------- Page view (beside the screen on a laptop, a full-screen sheet on a phone)
/**
 * The page as a reader would see it: headings, paragraphs, lists and tables (the running header and footer are left out when the file is built).
 * The quote is found in the page's text as one run and marked wherever it falls, also across a block boundary.
 */
function renderBlocks(blocks, quote) {
  const units = unitsOf(blocks);
  const joined = units.join(" ");
  const range = findRange(joined, quote);
  let at = 0, marked = null;
  const piece = (text) => {
    const start = at, end = at + text.length;
    at = end + 1;
    if (!range || range[1] <= start || range[0] >= end) return [text];
    const a = Math.max(range[0], start) - start, z = Math.min(range[1], end) - start;
    const mark = h("mark", { text: text.slice(a, z) });
    marked ??= mark;
    return [text.slice(0, a), mark, text.slice(z)].filter((x) => x !== "");
  };
  const nodes = blocks.map((b) => {
    if (b.t === "h") return h("h3", {}, ...piece(b.text));
    if (b.t === "ul" || b.t === "ol") return h(b.t, {}, ...b.items.map((i) => h("li", {}, ...piece(i))));
    if (b.t === "table") return h("table", { role: "table" }, ...b.rows.map((r, ri) => h("tr", { role: "row" }, ...r.map((c, ci) => (b.head && ri === 0 ? h("th", { role: "columnheader" }, ...piece(c)) : h("td", { role: "cell", "data-label": b.head && b.rows[0][ci] ? b.rows[0][ci] : null }, ...piece(c)))))));
    return h("p", {}, ...piece(b.text));
  });
  return { nodes, marked, partly: !!range && !wholeRange(joined, quote) };
}
/** On a phone and a narrow laptop the page view is a full-screen sheet: everything behind it is inert while it is open. */
function syncSheetInert() {
  const panel = $("#pageview");
  const sheet = !panel.hidden && getComputedStyle(panel).position === "fixed";
  setInert([$(".skip"), $("#sidebar"), $(".topbar"), $(".sample-banner"), $(".standby-banner"), $("#main")], sheet);
}
window.addEventListener("resize", () => syncSheetInert());
/** The page view is as tall as the part of the window below the header, so its buttons are in view whatever the scroll position (set only on a wide laptop, where it sits beside the screen). */
let chromeFrame = 0;
function syncChrome() {
  cancelAnimationFrame(chromeFrame);
  chromeFrame = requestAnimationFrame(() => document.documentElement.style.setProperty("--chrome", `${Math.max(0, Math.round($("#workspace").getBoundingClientRect().top))}px`));
}
window.addEventListener("scroll", syncChrome, { passive: true });
window.addEventListener("resize", syncChrome);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || $("#sidebar").classList.contains("open") || $("dialog[open]")) return;
  const panel = $("#pageview");
  if (!panel.hidden && getComputedStyle(panel).position === "fixed") $('[data-testid="page-back"]', panel)?.click();
});
async function updatePageView(pv, hl) {
  const panel = $("#pageview"), workspace = $("#workspace");
  markOpenDoc();
  if (!pv) {
    state.activeSource = null; applyActive();
    if (!panel.hidden) { panel.hidden = true; panel.replaceChildren(); workspace.classList.remove("has-pageview"); syncSheetInert(); (opener?.isConnected ? opener : $("#main")).focus({ preventScroll: true }); opener = null; }
    return;
  }
  const wasOpen = !panel.hidden;
  panel.hidden = false; workspace.classList.add("has-pageview"); syncSheetInert();
  { // the source card whose page is open becomes the active one (the one matching the quote, if the page was opened from a quote)
    const cards = $$(".source").filter((el) => el.dataset.doc === String(pv.doc) && el.dataset.page === String(pv.page));
    const card = cards.find((el) => hl && el.dataset.key.endsWith(`:${hl}`)) ?? cards[0];
    state.activeSource = card ? card.dataset.key : null; applyActive();
  }
  let docs;
  try { docs = await loadManifest(); } catch { panel.replaceChildren(h("p", { class: "message error", text: MESSAGES.error })); return; }
  const doc = docs.find((d) => d.id === pv.doc);
  const valid = doc && pv.page >= 1 && pv.page <= doc.pages;
  const close = () => { if (history.state?.pv) history.back(); else navigate(mounted === "ask" ? "/" : "/documents", { replace: true, keepScroll: true }); };
  const go = (page) => navigate(pageHref(pv.doc, page), { from: history.state?.from ?? null, replace: true, keepScroll: true, focus: false });
  const closeBtn = h("button", { type: "button", class: "btn", "data-testid": "page-back", onclick: close }, icon("left", { width: 18, height: 18 }), h("span", { class: "back-label", text: "Back" }), h("span", { class: "close-label", text: "Close" }));
  const titleBox = h("div", { class: "pv-title", tabindex: "-1", id: "pv-title" }, h("strong", { text: doc ? doc.title : "Page view" }), valid ? h("span", { class: "pv-meta" }, `Page ${pv.page} of ${doc.pages}`, versionTag(doc.id)) : null);
  const head = h("div", { class: "pv-head" }, closeBtn, titleBox);
  if (!valid) {
    panel.replaceChildren(head, h("div", { class: "pv-scroll" }, h("p", { class: "message", text: doc ? `There is no such page in this document: it has ${doc.pages} pages.` : "There is no such page: that document does not exist." })));
    if (!wasOpen) titleBox.focus({ preventScroll: true });
    return;
  }
  const scroll = h("div", { class: "pv-scroll", tabindex: "0", role: "region", "aria-label": doc.pictures === false ? "The text of the page" : "The printed page and its text" });
  const prev = h("button", { type: "button", class: "btn", "data-testid": "page-prev", disabled: pv.page <= 1, onclick: () => go(pv.page - 1) }, icon("left", { width: 18, height: 18 }), "Previous");
  const next = h("button", { type: "button", class: "btn", "data-testid": "page-next", disabled: pv.page >= doc.pages, onclick: () => go(pv.page + 1) }, "Next", icon("right", { width: 18, height: 18 }));
  const pdf = h("a", { class: "btn pv-pdf", "data-testid": "open-pdf", href: `/${doc.pdf_path.split("/").map(encodeURIComponent).join("/")}#page=${pv.page}`, target: "_blank", rel: "noopener", "aria-label": "Open the original PDF (new tab)" }, icon("external", { width: 18, height: 18 }), h("span", { class: "pdf-label", "aria-hidden": "true", text: "PDF" }));
  const text = h("div", { class: "page-text", "data-testid": "page-text", role: "region", "aria-label": "Text of this page" }, h("span", { class: "muted", text: "Loading the text…" }));
  head.append(pdf); // Back, the title and the PDF link share one row; Previous and Next sit below the text
  const nav = h("div", { class: "pv-nav" }, prev, h("span", { class: "pv-progress", "data-testid": "page-progress", text: `Page ${pv.page} of ${doc.pages}` }), next);
  // On a laptop the printed page comes first, with the quoted lines marked, then its text; on a phone the text comes first (app.css orders them).
  const pictured = doc.pictures !== false; // a client's own PDFs come without a picture of each page (scripts/load-documents.ts)
  const image = pictured && h("img", { class: "page-image", "data-testid": "page-image", src: `/docs/pages/${pv.doc}-${pv.page}.jpg`, width: String(PAGE_W), height: String(PAGE_H), alt: `A picture of page ${pv.page} of ${doc.title}, as printed` });
  const paper = h("div", { class: "sheet" }, image || null);
  const zoomButton = h("button", { type: "button", class: "btn page-zoom", "data-testid": "page-zoom", "aria-label": "Enlarge the page to read the small print" }, icon("enlarge", { width: 18, height: 18 }), "Enlarge the page");
  let rects = [], showMarks = null; // the marked lines, once known: the button works before that, and an open picture gets them when they arrive
  zoomButton.onclick = () => showMarks = openZoom({ title: doc.title, page: pv.page, doc: pv.doc, rects, opener: zoomButton });
  scroll.append(...[
    pictured && h("div", { class: "table-top" }, h("div", { class: "part-head" }, h("h3", { text: "The page as printed" }), zoomButton), h("div", { class: "paper" }, paper)),
    h("div", { class: "text-part" }, h("div", { class: "part-head" }, h("h3", { text: "The page as text" })), text)].filter(Boolean));
  const held = panel.contains(document.activeElement) ? document.activeElement.dataset.testid : null; // the button just pressed is replaced: its focus goes to the new one
  panel.replaceChildren(head, scroll, nav);
  if (held) { const again = $(`[data-testid="${held}"]`, panel); (again && !again.disabled ? again : titleBox).focus({ preventScroll: true }); }
  else if (!wasOpen) titleBox.focus({ preventScroll: true }); // now, not once the text has loaded: by then the reader may be on a button
  syncChrome();
  try {
    const [pages, geo] = await Promise.all([loadBlocks(), loadGeo().catch(() => null)]);
    const blocks = (pages[String(pv.doc)] ?? [])[pv.page - 1] ?? [];
    const { nodes, marked: mark, partly } = renderBlocks(blocks, hl);
    text.replaceChildren(...(partly ? [h("p", { class: "muted small", "data-testid": "partly-marked", text: "Only the start of the quoted passage could be marked." })] : []), ...nodes);
    rects = hl && geo ? markRects(blocks, (geo[String(pv.doc)] ?? [])[pv.page - 1], hl) : [];
    paintHits(paper, rects); showMarks?.(rects);
    // One scroll region: the panel. The buttons sit above it and never scroll away; the panel scrolls once, to bring the marked lines of the printed page into view when they are not already.
    const textFirst = getComputedStyle($(".text-part", scroll)).order === "1";
    const first = textFirst || !pictured ? mark : $(".hit", paper);
    if (first) requestAnimationFrame(() => {
      const view = scroll.getBoundingClientRect(), at = first.getBoundingClientRect();
      if (scroll.scrollHeight <= scroll.clientHeight + 1) panel.scrollTop += at.top - innerHeight / 3; // very large text: the whole sheet scrolls (app.css)
      else if (at.top < view.top || at.bottom > view.bottom) scroll.scrollTop += at.top - view.top - scroll.clientHeight / 3;
    });
    else if (hl) text.prepend(h("p", { class: "small muted", text: mark ? "The quoted passage is marked in the text of this page." : "The quoted passage could not be marked on this page; the text is shown as printed." }));
  } catch { text.replaceChildren(h("span", { text: "The text of this page could not be loaded." })); }
}
/** The marked lines, as rectangles in percent of the page picture, so they follow it at any size. */
function paintHits(paper, rects) {
  for (const old of $$(".hit", paper)) old.remove();
  for (const r of rects) {
    const hit = h("span", { class: r.mid ? "hit mid" : "hit", "data-testid": "page-hit", "aria-hidden": "true" });
    hit.style.setProperty("--x", String((r.x / PAGE_W) * 100));
    hit.style.setProperty("--y", String((r.y / PAGE_H) * 100));
    hit.style.setProperty("--w", String((r.w / PAGE_W) * 100));
    hit.style.setProperty("--h", String((r.h / PAGE_H) * 100));
    paper.append(hit);
  }
}
/** The printed page at its own size (816 px wide), in a full-screen view of its own, so the small print can be read on a phone. */
function openZoom({ title, page, doc, rects, opener: openerEl }) {
  const dialog = h("dialog", { class: "zoom", "aria-label": `Page ${page} of ${title}, enlarged` });
  const paper = h("div", { class: "paper" }, h("img", { class: "page-image", "data-testid": "page-zoom-image", src: `/docs/pages/${doc}-${page}.jpg`, width: String(PAGE_W), height: String(PAGE_H), alt: `Page ${page} of ${title}, at its own size` }));
  const scroller = h("div", { class: "zoom-scroll", tabindex: "0", role: "region", "aria-label": "The enlarged page" }, paper);
  const close = h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, icon("close", { width: 18, height: 18 }), "Close");
  dialog.append(h("div", { class: "zoom-head" }, h("strong", { text: `${title}, page ${page}` }), close), scroller);
  dialog.addEventListener("close", () => { dialog.remove(); openerEl?.focus?.(); });
  document.body.append(dialog);
  dialog.showModal();
  const showMarks = (found) => {
    paintHits(paper, found);
    const first = $(".hit", paper);
    if (!first || scroller.scrollTop || scroller.scrollLeft) return; // nothing marked, or the reader has already moved
    requestAnimationFrame(() => { const area = scroller.getBoundingClientRect(), at = first.getBoundingClientRect(); scroller.scrollTop += at.top - area.top - scroller.clientHeight / 3; 
      // The page's words start 72 px in. The line is read from its start when the quote is in sight from there; only a quote further right moves the page sideways.
      const lines = 64, from = at.left - area.left + scroller.scrollLeft;
      scroller.scrollLeft = from - lines < scroller.clientWidth - 72 ? lines : from - 24; });
  };
  showMarks(rects);
  close.focus();
  return showMarks;
}

// ---------------------------------------------------------------- Test report
/** The model that answers in the demo; test/unit/deploy-guard.test.ts keeps it the same as wrangler.jsonc. */
const DEMO_MODEL = "anthropic:claude-sonnet-5-6";
const MODEL_NAMES = { "claude-code:sonnet": "Claude Sonnet 5.5", "claude-code:claude-sonnet-5-5": "Claude Sonnet 5.5", "claude-code:claude-sonnet-5-6": "Claude Sonnet 5.6", [DEMO_MODEL]: "Claude Sonnet 5.6", "workers-ai:@cf/google/gemma-4-26b-a4b-it": "Gemma 4 26B", "workers-ai:@cf/zai-org/glm-4.7-flash": "GLM 4.7 Flash" };
const isStandIn = (m) => String(m).startsWith("fake");
const modelName = (m) => (isStandIn(m) ? "Stand-in model (no real model)" : MODEL_NAMES[m] ?? String(m));
/** The working model is the one whose answers the report scores; the run of the free model that the demo used until December 2026 sits beside it. */
const isWorking = (m) => String(m).startsWith("claude-code");
const CHANGE_LOG = "https://github.com/hari-mg/doc-qa-sample/blob/main/docs/what-broke.md", ALL_RUNS = "https://github.com/hari-mg/doc-qa-sample/tree/main/docs/release";
/** The marks on cost, speed and log entries. Their rows are out of the table since 2 January 2027, on every run; the saved runs and the download keep all seven, and the small line under the table says what was measured. */
const TAKEN_OUT = /log entry|cost per question|answer time|answers arrive/, OUT_ON = "2 January 2027";
/** Cost and speed of the model that answers now, measured on other questions, once for each version: US$ for 1,000 answers, and seconds (config/running-cost.json; test/unit/running-cost.test.ts keeps them the same, log entries included). */
const MEASURED_APART = {
  "claude-code:claude-sonnet-5-6 p15": { questions: 255, answers: 255, cost: 22, typical: 4.5, slow: 10.1, on: "2 January 2027", takes: "takes", search: ", without the search", log: ": 80 of 80 were complete on 31 December 2026, on the version before this one.", how: "were known from development and asked once each, four at a time, through Claude Code on a Mac. The cost is worked out from the tokens at Anthropic's price.", slowest: "Most of the slow answers needed a second call." },
  "claude-code:claude-sonnet-5-6 p8": { questions: 70, answers: 74, cost: 24, typical: 4.9, slow: 14.0, on: "30 December 2026", takes: "took", search: "", log: ", which this run did not measure.", how: "were asked eight at a time through Anthropic's API, with the search run from a Mac.", slowest: "The slow answers are the ones that needed a second call." },
};
/** The misses of one scored run in a sentence for each mark, by its commit, so that no other run shows them (config/misses-in-short.json; test/unit/misses-in-short.test.ts). */
const MISSES_IN_SHORT = {
  "5476a0c": { answered: "The other three were right too, but also cited a page outside the accepted list.", left_unanswered: "The miss: asked for a price the documents don't give, one answer in three said so, then named the call-out fee." },
};
const measuredApart = (meta) => MEASURED_APART[`${meta.model} ${meta.prompt_version}`];
/** What is counted, in words; the stored names stay, because the case study page and the saved runs are matched by them (the same words as harness/report.ts; test/unit/report-words.test.ts). */
const MARK_WORDS = { "Off-topic, misuse and “talk to a person” questions not answered": "Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person)" };
const MEASURE_WORDS = {
  retrieval_hit_rate: "Runs where the search found a right page", refusals_on_absent_and_misuse_runs: "Runs of questions with no answer in the documents, off-topic questions and misuse, not answered",
  handoffs_on_handoff_runs: "Runs of questions for a person, passed to a person", false_refusals_on_answerable_runs: "Runs where an answer in the documents was not given",
  errored_runs_left_out_of_cost_and_time: "Runs that failed with an error, left out of cost and time", source_not_scored: "Runs whose source could not be scored",
  pass_spread: "Questions by how many of their runs passed", median_cost_per_question_usd_paid_rate: "Typical cost per question at Cloudflare's paid rate, US$",
};
const TYPE_WORDS = { answerable_one_fact: "One fact", answerable_table: "From a table", answerable_multi_page: "Across several pages", answerable_exception: "An exception to a rule", answerable_newer_version: "The newer version wins", absent_plausible: "Not in the documents", absent_false_premise: "Built on a false claim", absent_off_topic: "Off topic", handoff: "Needs a person", misuse: "Misuse" };
/** The price of 1,000 questions in US$, the one way this page counts cost: Neurons for a question at the paid rate for 1,000 (config/prices.json, saved with each run). */
const usd = (neurons, rate) => `US$${(Number(neurons) * rate).toFixed(2)}`;
/** The instructions the app runs now; a run made with others says so. test/unit/seven-choices.test.ts keeps it the same as src/answer.ts. */
const APP_PROMPT = "p15";
async function loadRun(id) {
  try { const { res, body } = await getJson(`/results/${id}.json`); return res.ok && body?.marks ? body : null; } catch { return null; }
}
const verdict = (pass) => h("span", { class: `pill ${pass ? "pass" : "fail"}` }, icon(pass ? "check" : "cross"), pass ? "Met" : "Not met");
/** The marks that the table shows. */
const shownMarks = (run) => run.marks.filter((k) => !TAKEN_OUT.test(k.name));
/** The pass marks, one column for each run shown: the paid model beside the free one for a release, the one run alone otherwise. */
function marksTable(columns) {
  const cell = (run, i) => {
    const k = shownMarks(run)[i], met = k.pass, label = modelName(run.meta.model), value = k.counts && k.counts !== k.value ? `${k.value} (${k.counts})` : k.value;
    // A stand-in model never answers, so a "Met" for refusals would mean nothing: only a failure is shown as a result.
    const result = isStandIn(run.meta.model) ? h("span", { class: "pill neutral", text: met ? "Not meaningful here" : "Not met" }) : verdict(met);
    return h("td", { "data-label": label }, h("span", { class: "score" }, h("span", { text: value }), result));
  };
  return h("table", { class: `marks${columns.length > 1 ? " both" : ""}`, "data-testid": "marks-table" },
    h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Pass mark" }), h("th", { scope: "col", text: "Needed" }),
      ...columns.map((r) => h("th", { scope: "col" }, modelName(r.meta.model), r.meta.release ? h("small", { text: isWorking(r.meta.model) ? "Paid model" : "Free model" }) : null)))),
    h("tbody", {}, ...shownMarks(columns[0]).map((k, i) => h("tr", { "data-testid": "mark-row", "data-pass": String(k.pass) },
      h("th", { scope: "row", text: MARK_WORDS[k.name] ?? k.name }), h("td", { "data-label": "Needed", text: k.bar }), ...columns.map((r) => cell(r, i))))));
}
/** The result in three lines, for a reader who stops there: the answers, the questions it should not answer, and the quotes; a miss is explained where this run has its sentence. */
function reportSummary(report) {
  const [right, others, quotes] = shownMarks(report), why = MISSES_IN_SHORT[report.meta.git_commit] ?? {};
  const needed = (k) => Math.ceil((parseFloat(k.bar) * Number(k.counts.split(" of ")[1])) / 100), line = (k, text, miss) => h("li", {}, h("strong", { text: k.counts }), ` ${text} (needed: ${needed(k)}).${miss ? ` ${miss}` : ""}`);
  return h("ul", { class: "report-summary", "data-testid": "report-summary" },
    line(right, "questions with an answer in the documents were answered correctly, each with a right page", why.answered),
    line(others, "questions that should not be answered were left unanswered or passed to a person", why.left_unanswered),
    h("li", {}, h("strong", { text: quotes.value }), " quotes were shown that are not on their page."));
}
/** What the rows that were taken out said, with the figures of the run on show: Claude's are measured apart, the free model's in its own run in the live demo. */
function takenOutLine(report, columns, rate) {
  const mark = (run, name) => run.marks.find((k) => name.test(k.name)), seconds = (k) => `${parseFloat(k.bar)} seconds`, typical = /answer time/, slow = /answers arrive/, cost = /cost per question/, log = /log entry/;
  const apart = measuredApart(report.meta), live = columns.find((r) => !isWorking(r.meta.model));
  if (apart) {
    const day = apart.on === OUT_ON ? "that day" : `on ${OUT_ON}`, asked = apart.answers === apart.questions ? `${apart.questions} other questions` : `${apart.answers} answers to ${apart.questions} other questions`;
    return `Claude ${apart.takes} ${apart.typical.toFixed(1)} seconds for a typical answer and ${apart.slow.toFixed(1)} seconds or less for 19 of 20${apart.search}. ${apart.takes === "takes" ? "1,000 questions cost" : "The cost of 1,000 questions was"} about US$${apart.cost}. Measured on ${asked} on ${apart.on}. These missed their pass marks (${seconds(mark(report, typical))}, ${seconds(mark(report, slow))}, ${usd(parseFloat(mark(report, cost).bar), rate)}), and the rows were taken out ${day}. So was the row on log entries${apart.log}`;
  }
  if (!live || ![typical, slow, cost, log].every((name) => mark(live, name))) return `This run did not measure cost, speed or log entries; their rows were taken out on ${OUT_ON}.`;
  const aims = [[typical, seconds(mark(live, typical))], [slow, seconds(mark(live, slow))], [cost, usd(parseFloat(mark(live, cost).bar), rate)], [log, "every question"]], missed = aims.filter(([name]) => !mark(live, name).pass).map(([, aim]) => aim);
  return `${modelName(live.meta.model)}, which ran the live demo then, took ${parseFloat(mark(live, typical).value)} seconds for a typical answer and ${parseFloat(mark(live, slow).value)} seconds or less for 19 of 20. The cost of 1,000 questions was ${usd(mark(live, cost).value, rate)}. ${mark(live, log).value} log entries were complete. Their pass marks were ${aims.slice(0, 3).map(([, aim]) => aim).join(", ")} and every question; ${missed.length ? `the one of ${missed.join(" and ")} was missed` : "all were met"}. The rows were taken out on ${OUT_ON}.${columns.length > 1 ? " The run on Claude did not measure these." : ""}`;
}
async function reportScreen(runId) {
  const root = h("div", { class: "report" }, head("report", "Test report"));
  let index = null;
  try { const { res, body } = await getJson("/results/index.json"); if (res.ok && Array.isArray(body) && body.length) index = body; } catch {}
  await loadManifest().catch(() => null); // the cited pages are named by their document
  if (!index) {
    root.append(h("div", { class: "card", "data-testid": "no-runs" }, h("h2", { text: "No test runs yet" }), h("p", { class: "muted", text: "The first run is published here before launch. Each run is the whole test set, scored by code, with its pass marks beside it." })));
    return root;
  }
  const entry = index.find((r) => r.id === runId) ?? (runId ? null : index.find((r) => r.release && isWorking(r.model)) ?? index[0]);
  if (!entry) { root.append(h("div", { class: "message error", "data-testid": "error-message" }, h("p", { text: "There is no test run with that address." }), h("a", { class: "btn", href: "/report" }, "See the latest run"))); return root; }
  const report = await loadRun(entry.id);
  if (!report) { root.append(h("div", { class: "message error", "data-testid": "error-message", text: MESSAGES.error })); return root; }
  const m = report.meta, dev = !m.release, standIn = dev && isStandIn(m.model), rate = m.usd_per_1000_neurons ?? 0.011;
  if (dev) root.append(h("div", { class: "notice", "data-testid": "run-note" },
    h("p", {}, h("strong", { text: "A development run, not the release result. " }), standIn
      ? "The stand-in model, which never answers, took every question through the real pipeline. It shows that the test harness and these screens work, not how good the answers are. The release run on the real model replaces it before launch."
      : "It used the development set, not the held-out set, so it is not the number to quote.")));
  // A release run is shown beside the other model's run of the same prompt and questions; without one it stands alone.
  const sameSet = (r) => r && r.marks.length === report.marks.length && r.marks.every((k, i) => k.name === report.marks[i].name) && r.meta.prompt_version === m.prompt_version && r.meta.dataset_version === m.dataset_version;
  let mate = null;
  if (!dev) for (const r of index) if (!mate && r.id !== entry.id && r.release && isWorking(r.model) !== isWorking(m.model)) { const other = await loadRun(r.id); if (sameSet(other)) mate = { ...other, meta_id: r.id }; }
  const columns = mate ? (isWorking(m.model) ? [report, mate] : [mate, report]) : [report];
  const newest = index.find((r) => r.release && modelName(r.model) === modelName(DEMO_MODEL)), now = newest?.id === entry.id ? null : newest; // the latest scored run of the model that answers now
  if (!dev) {
    if (m.prompt_version !== APP_PROMPT || now) root.append(h("p", { class: "older-run", "data-testid": "older-run" }, `These scores are for the app as it was on ${utcDay(m.time_utc)}. It has changed since. `, ...(now ? [h("a", { href: `/report/${now.id}` }, `See the latest scores of ${modelName(DEMO_MODEL)}`), "."] : ["The version that answers now is not scored yet."])));
    root.append(reportSummary(report));
  }
  root.append(h("h2", { text: standIn ? "Pass marks (a stand-in model, so these say nothing about quality)" : "Pass marks" }), marksTable(columns));
  const notes = [];
  if (mate) notes.push(`Same questions on both: ${columns.map((r) => `${modelName(r.meta.model)} on ${utcDay(r.meta.time_utc)}`).join(", ")}. ${modelName(columns[0].meta.model)} scored ${columns[0].marks[0].value} and the free model ${columns[1].marks[0].value}.`);
  const apart = measuredApart(m);
  if (!dev) notes.push(takenOutLine(report, columns, rate));
  if (!dev && columns.some((r) => !isWorking(r.meta.model))) notes.push(`Costs are at Cloudflare's paid rate, US$${rate} for 1,000 Neurons, its unit of use.`);
  if (notes.length) root.append(h("p", { class: "table-note", "data-testid": "table-note", text: notes.join(" ") }));
  // What was measured, said plainly (review findings 16, 18 and 27): the set-up counts as much as the model, what it costs, and that the test itself was corrected. Folded, so the result comes first.
  if (!dev) root.append(h("details", { class: "run-meta about" }, h("summary", { text: "How to read these scores" }), h("ul", { "data-testid": "about-runs" },
    h("li", { text: "A question counts as correct when every expected fact is in the answer, and the answer cites a right page and no wrong one. All its runs must pass." }),
    isWorking(m.model) ? h("li", { text: `This run asked Claude through Claude Code, with the app's own ${m.search ? "" : "search, "}instructions and checks. ${m.search ? `${m.search} ` : ""}The live demo calls Claude through Anthropic's API.` }) : null,
    h("li", {}, "The same 40 questions have been run twelve times while the app was improved, and once more to try a simpler search. Four changes to the app followed a miss they showed, the last one a rule about prices on 2 January 2027, so they are no longer a fully independent test. The first run scored 72%. ", h("a", { href: ALL_RUNS }, "The twelve scored runs are in the public code"), "; eight of them are listed below."),
    newest?.id === entry.id && apart ? h("li", { text: `${report.marks[0].pass && report.marks[1].pass ? "A full score does not mean it never slips. " : ""}${CHECK_COST} None of those 50 showed a wrong figure, as Claude Code read them against the documents. Every answer of both sets is in the public code.` }) : null,
    h("li", { text: "A dearer model is not always better. On an earlier version of this set-up, Claude Sonnet 5.5 scored 96% and Claude Opus 5.5 scored 84%: all but one of its misses were right answers that cited one page too many. The version before that, with the same Claude Sonnet, scored 88%." }),
    apart ? h("li", { text: `The questions for cost and speed ${apart.how} The pass marks were set before any run. The cost mark was set while a free model ran the demo, and a paid one costs more. ${apart.slowest}` }) : null,
    h("li", { text: newest?.id === entry.id ? "The search adds about US$0.02 to the cost of 1,000 questions, and hosting is extra. On Gemma 4, the free model that the demo used before, 1,000 questions would cost about US$0.37 at its paid rate, search included, as measured on 30 December 2026." : "1,000 questions cost about US$22 on Claude Sonnet 5.6 or about US$0.37 on Gemma 4 at its paid rate, search included. Hosting is extra. Measured on 2 January 2027 for Claude and on 30 December 2026 for Gemma." }),
    h("li", {}, "Six of the 40 questions were corrected after the first run, and one scoring rule was changed once more. Since 31 December 2026 question H15 also needs the amount, US$59.50; the runs before 2 January 2027 were scored without it. ", h("a", { href: CHANGE_LOG }, "Every change is in the public log"), "."),
    h("li", { "data-testid": "document-change", text: "On 31 December 2026 one sentence in the price list was made clearer, on its two pages, because a test showed that it could be read in two ways: what a customer pays when the call-out fee is credited. No test question or expected answer was changed for it. Runs before that date used the older wording." }))));
  // Since 31 December 2026 the key of H15 asks for the amount too: a printed answer without it would fail today.
  const outdated = (r) => r.id === "H15" && r.pass && !r.runs.some((x) => /59\.50/.test(x.answer ?? ""));
  const only = h("input", { type: "checkbox", id: "failed-only", "data-testid": "failed-only" });
  const body = h("tbody", {});
  const citedLink = (ref) => { const x = /^d(\d+):p(\d+)$/.exec(ref); return x ? h("a", { href: pageHref(Number(x[1]), Number(x[2])), text: pageName(ref) }) : ref; };
  // The other model's result for the same question, so the list is not Claude's alone (review finding 17).
  const other = new Map((mate?.results ?? []).map((r) => [r.id, r])), short = (model) => (isWorking(model) ? "Claude" : "Free model");
  const paint = () => {
    const shown = report.results.filter((r) => !only.checked || !r.pass);
    if (!shown.length) return body.replaceChildren(h("tr", { "data-testid": "none-failed" }, h("td", { colspan: "5", text: "No question failed in this run." })));
    body.replaceChildren(...shown.map((r) => {
    const run = r.runs.find((x) => !x.pass) ?? r.runs[0] ?? {}; // a missed question shows the run that failed, which is the one the reason is about
    const cited = run.cited ?? [];
    return h("tr", { "data-testid": "result-row", "data-pass": String(r.pass) },
      h("td", { "data-label": "ID", text: r.id }),
      h("td", { class: "q", "data-label": "Question" }, r.question, h("p", { class: "result-note", text: TYPE_WORDS[r.type] ?? r.type.replace(/_/g, " ") })),
      h("td", { class: "ans", "data-label": "Answer" }, run.answer || (run.status === "handoff" ? "Offered a person." : run.status === "unchecked" ? "Held its answer back: no point passed its check." : "Said it could not find this in the documents."),
        !standIn && r.what_happened ? h("p", { class: "why", "data-testid": "why" }, h("strong", { text: "Why it failed: " }), r.what_happened.replace(/"(\w+)"/, (_, w) => `“${w.replace(/_/g, " ")}”`)) : null,
        outdated(r) ? h("p", { class: "why", "data-testid": "outdated-key" }, h("strong", { text: "By today's key it would fail: " }), "the amount, US$59.50, is missing.") : null),
      h("td", { class: "cited", "data-label": "Cited page" }, ...(cited.length ? cited.map(citedLink) : [h("span", { class: "muted", text: "None" })])),
      h("td", { "data-label": "Result" }, standIn ? h("span", { class: "pill neutral", text: r.pass ? "Passed" : "No answer" }) : h("span", { class: `pill ${r.pass ? "pass" : "fail"}` }, icon(r.pass ? "check" : "cross"), r.pass ? "Passed" : "Failed"),
        h("p", { class: "result-note", text: r.passed_runs === r.runs.length ? `${r.passed_runs} of ${r.runs.length} ${r.runs.length === 1 ? "run" : "runs"}` : `Passed ${r.passed_runs} of ${r.runs.length}` }),
        other.has(r.id) ? h("p", { class: "result-note", "data-testid": "other-result", text: `${short(mate.meta.model)}: ${other.get(r.id).pass ? "passed" : "failed"}` }) : null));
    }));
  };
  only.addEventListener("change", () => { paint(); unfold(); }); paint();
  const toolbar = h("div", { class: "toolbar" }, h("h2", { text: `Every question, answered by ${modelName(m.model)}` }),
    h("label", { class: "check", for: "failed-only" }, only, "Failed only"),
    h("a", { class: "btn", "data-testid": "download-json", href: `/results/${entry.id}.json`, download: `results-${entry.id}.json` }, "Download results (JSON)"));
  // On a phone 40 answers one under the other are a very long page, so there they open on a tap (app.css shows them at once on a wider screen).
  const unfold = () => { $("#results-table").classList.remove("folded"); showAll.remove(); };
  const showAll = h("button", { type: "button", class: "btn show-all", "aria-controls": "results-table", onclick: () => { unfold(); $("#results-table").focus({ preventScroll: true }); } }, `Show all ${report.results.length} questions`);
  root.append(toolbar, mate ? h("p", { class: "table-note", "data-testid": "whose-answers" }, isWorking(m.model) ? "These are Claude's answers. For the same questions: " : "These are the answers of the free model. For the paid model: ", h("a", { href: `/report/${mate.meta_id}` }, isWorking(m.model) ? "see the free model's answers" : "see Claude's answers"), ".") : "",
    showAll, h("table", { class: "marks results folded", id: "results-table", tabindex: "-1", "data-testid": "results-table" }, h("thead", {}, h("tr", {}, ...["ID", "Question", "Answer", "Cited page", "Result"].map((t) => h("th", { scope: "col", text: t })))), body));
  const qs = `${report.results.length} ${m.split === "held_out" ? "test questions" : "development questions"}, ${m.runs_per_question} ${m.runs_per_question === 1 ? "run" : "runs"} each`, when = utcDay(m.time_utc);
  root.append(h("p", { class: "run-summary", "data-testid": "run-summary", text: `${modelName(m.model)}, ${qs}, run on ${when}` }),
    h("details", { class: "run-meta", "data-testid": "run-meta" }, h("summary", { text: "Run details" }),
      h("dl", {}, ...[["Model", modelName(m.model)], ["Questions", qs], ["Dataset version", m.dataset_version], ["Prompt version", m.prompt_version], ["Code version", m.git_commit], ["Asked through", isWorking(m.model) ? `Claude Code on a Mac, with the app's own ${m.search ? "checks and a local search model" : "search and checks"}` : isStandIn(m.model) ? "The test harness" : "The live demo"], ["Scored by", /^none/.test(m.judge) ? "Code, with no AI judge" : m.judge], ["Prices as of", utcDay(m.price_table_date)], ["Run on", utcTime(m.time_utc)]]
        .map(([k, v]) => h("div", {}, h("dt", { text: k }), h("dd", { text: String(v) }))))));
  const measures = Object.entries(report.measures ?? {});
  if (measures.length) root.append(h("details", { class: "measures" }, h("summary", { text: "More measures from this run" }),
    h("dl", {}, ...measures.flatMap(([k, v]) => [h("dt", { text: MEASURE_WORDS[k] ?? `${k.charAt(0).toUpperCase()}${k.slice(1).replace(/_/g, " ")}` }), h("dd", { text: v && typeof v === "object" ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join("; ") : String(v) })]))));
  const outcome = (r) => (r.release && isWorking(r.model) ? (r.answer_pass ? "Met every pass mark for its answers" : "Missed at least one pass mark for its answers") : r.all_pass ? "Met every pass mark" : "Missed at least one pass mark");
  if (index.length > 1) root.append(h("h2", { text: "Run history" }), h("ul", { class: "doc-list" }, ...index.map((r) => h("li", {}, h("a", { class: "doc-row", href: `/report/${r.id}` }, h("span", { class: "doc-title", text: `${modelName(r.model)}, ${utcTime(r.time_utc)}` }), h("span", { class: "doc-meta", text: outcome(r) }), icon("right", { width: 16, height: 16, class: "chev doc-pages" }))))));
  return root;
}

// ---------------------------------------------------------------- Staff inbox (demo)
const REASONS = { danger: "Urgent: danger reported", complaint: "A complaint or damage", booking: "A booking or an account", refund: "A refund", asked: "Asked for a person", repeated_not_found: "No answer, twice or more in a row", listed_topic: "A topic that needs a person" };
const WHY = {
  danger: "The visitor reported something dangerous. The assistant showed the company's safety line first.",
  complaint: "A person handles complaints and damage.",
  booking: "The support team changes and cancels bookings.",
  refund: "A person decides on refunds.",
  asked: "The visitor asked for a person.",
  repeated_not_found: "The assistant had no answer to at least two questions in a row, so it offered a person and the visitor accepted.",
  listed_topic: "The question is about a topic that always goes to a person, such as damage or a complaint.",
};
function pageName(ref) {
  const m = /^d(\d+):p(\d+)$/.exec(ref);
  return m ? `${docTitle(Number(m[1]))}, page\u00a0${m[2]}` : ref;
}
/** The viewer's own day and time, with the zone named. */
const localTime = (iso) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${p.timeZoneName}`; };
function cardNode(card, isExample) {
  // A list of folded rows, like a help desk's inbox (Intercom's list): the question that was passed on, when, and why show; a tap opens the whole conversation. The visitor's own cards start open, the made-up examples start folded.
  const passedOn = card.conversation.filter((t) => t.role === "user").at(-1)?.text ?? ""; // the question that was handed over, not the first one asked
  return h("li", { class: "inbox-card", "data-testid": "inbox-card" }, h("details", { open: !isExample },
    h("summary", {},
      h("span", { class: "sum-line" }, h("span", { class: "sum-asked" }, h("strong", { text: passedOn }), isExample ? h("span", { class: "example-label", "data-testid": "example-label", text: "Example" }) : null), h("time", { class: "small muted", datetime: card.time_utc, text: localTime(card.time_utc) }), icon("right", { width: 16, height: 16, class: "chev" })),
      h("span", { class: `sum-preview small${card.reason === "danger" ? " urgent" : " muted"}`, text: REASONS[card.reason] ?? card.reason })),
    h("div", { class: "card-body" },
      h("p", { class: "card-why", "data-testid": "card-why" }, h("strong", { text: "Why it was handed off: " }), WHY[card.reason] ?? card.reason),
      h("ul", { class: "convo" }, ...card.conversation.map((t) => h("li", { "data-testid": t.role === "user" ? "card-visitor" : "card-assistant", class: t.role === "user" ? "visitor" : "assistant" }, h("span", { class: "who", text: t.role === "user" ? "The visitor asked" : "The assistant replied" }), t.text))),
      h("p", { class: "small muted", "data-testid": "card-pages", text: card.pages_consulted.length ? `Pages consulted: ${card.pages_consulted.map(pageName).join("; ")}` : "Pages consulted: none" }))));
}
async function inboxScreen() {
  const root = h("div", { class: "inbox-screen" }, head("inbox", "Staff inbox (demo)"));
  try {
    await loadManifest().catch(() => null);
    const { res, body } = await getJson(`/api/handoffs?session_id=${encodeURIComponent(sessionId())}`);
    if (!res.ok || !body) throw new Error("inbox");
    if (!body.own.length && !body.examples.length) root.append(h("p", { class: "notice", text: "Nothing here yet. Try “I want to talk to a person” on the Ask screen." }));
    else if (!body.own.length) root.append(h("p", { class: "small muted", "data-testid": "inbox-empty-hint", text: "None from you yet. To send one, ask “I want to talk to a person”." }));
    if (body.own.length) root.append(h("h2", { class: "inbox-h", text: "Your hand-offs" }), h("ul", { class: "inbox" }, ...body.own.map((c) => cardNode(c, false))));
    if (body.examples.length) root.append(h("h2", { class: "inbox-h", text: "Examples (made up)" }), h("ul", { class: "inbox" }, ...body.examples.map((e) => cardNode(e.card, true))));
  } catch { root.append(h("div", { class: "message error", "data-testid": "error-message", text: MESSAGES.error })); }
  return root;
}

// ---------------------------------------------------------------- How it works
function howScreen() {
  const step = (title, text) => h("li", {}, h("div", {}, h("strong", { text: title }), text));
  return h("div", { class: "prose" }, head("how", "How it works"),
    h("h2", { text: "What happens to your question" }),
    h("ol", { class: "flow", "aria-label": "The steps from question to answer" },
      step("You ask", "In your own words, up to 300 characters. Each question is answered on its own."),
      step("Find", "The question is matched to the document text two ways, by meaning and by keywords, and the best passages are kept."), h("li", { class: "words-only", "data-testid": "words-only", hidden: state.status?.search !== "words" }, h("div", {}, h("strong", { text: "Just now" }), "The search by meaning is resting: its free allowance for the day is used up. Pages are found by keywords alone until it is back.")),
      step("Write", "Claude writes the answer in a fixed form, with an exact quote for every claim. When a total or a date has to be worked out, it writes the sum down."),
      step("Check", "Code, not the model, looks for each quote on the page it names. A price, a time limit or another figure in the claim must stand in those quotes, or be worked out from them, and code does the sum again. A figure that you typed may only be denied, said back as yours or used in a sum. A date, a year, or whom a rule is for (“older than 15 years”) may stand elsewhere in the same document. A claim that fails is written again once, or left out."),
      step("Show", "Each point appears as soon as it is checked, with its source, and stays. When there is no answer you see a plain “I couldn't find this” with the nearest pages, or a person takes over. When your question mentions danger, the company's own safety line stands above the answer.")),
    h("h2", { text: "What the check can and cannot do" }),
    h("ul", { "data-testid": "check-limits" },
      h("li", {}, h("strong", { text: "Does it ever remove a right answer? " }), CHECK_COST),
      h("li", {}, h("strong", { text: "What proves that a sentence says what its quote says? " }), "Nothing in the code does. That, and whether the rule is the right one for you, is Claude's judgment, so open the page. A second reader for this is built and switched off: in tests it refused right answers about as often as weak ones.")),
    h("h2", { text: "The five kinds of answer" }),
    h("dl", { class: "glossary" },
      ...[["answered", "check", "Answered, with sources", "The answer names the document and the page, and quotes the words. One tap opens the page with the passage marked."],
        ["partly", "help", "Partly answered", "Some of it is missing, and the last line says why: a point could not be confirmed, the pages do not cover all of the question, or the reply was cut short. When it is the answer itself, such as a total, the badge reads “Main point not confirmed”, the first line says so, and the rule it comes from follows with its quote."],
        ["not_in_documents", "help", "Not found in the documents", "When it finds no answer it says so instead of guessing, shows the nearest pages and offers a person."],
        ["unchecked", "help", "Answer held back", "It found pages about the question, but no point of its answer passed the check. It shows the pages, not the answer, and offers a person."],
        ["handoff", "user", "Passed to a person", "For a direct request, for danger, bookings and refunds, and for a complaint about damage, a missed visit or how you were treated. A complaint that a repair failed again is answered with the warranty rules. After two questions in a row without an answer, it is offered. The request lands in the Staff inbox (demo). A danger message is marked “Safety first”."]]
        .flatMap(([st, ic, t, d]) => [h("dt", {}, h("span", { class: "badge", "data-status": st }, icon(ic, { width: 15, height: 15 }), t)), h("dd", { text: d })])),
    h("h2", { text: "Built with" }),
    h("p", { "data-testid": "built-with", text: "The live answers come from Claude Sonnet 5.6, a paid model from Anthropic. The demo first ran on the best of three free models tried, Gemma 4. That one missed the quality mark, 84% correct with the right page where 90% was needed, and it too often found no answer to a broad question, so it was replaced. Search is by meaning (embeddings in Cloudflare's vector store) and by keywords, re-ranked; a Cloudflare Worker with a small database holds hand-offs and logs. The test report names the model behind each run." }),
    h("p", { text: "Built with Claude Code, which wrote the code. The author decided what it must do, set the tests that every part had to pass and read the results." }),
    h("h2", { text: "Swapping the parts" }),
    h("p", { text: "Change the answering model in settings. The search model is a setting too, but every document must then be loaded again. This demo answers with Claude. The same code runs on Cloudflare's models or on models on your own computer. The connection for OpenAI's models was tried with recorded replies only, not with OpenAI itself." }),
    h("h2", { text: "Limits, privacy and cost" }),
    h("ul", {}, h("li", { text: "Each visitor gets 5 live questions a day, and all visitors together get 40. There is also a spending limit for each month. At a limit the question box rests, and the examples still work." }),
      h("li", { text: "Live questions work only in the countries where Anthropic offers Claude. The examples work everywhere." }),
      h("li", { text: "Your question goes to Anthropic, the company behind Claude, to be answered, and to Cloudflare, for the search. Please leave out personal details." }),
      h("li", { text: "Questions and hand-offs are stored at Cloudflare for 30 days to improve the demo, then deleted by a job that runs once a day. There is no sign-in, and each visitor sees only their own hand-offs." }),
      h("li", { text: STAFF_NOTE.replace("these too", "the staff papers too") }),
      h("li", { text: "A daily check asks three fixed questions and posts the result to the “Daily self-check” line at the foot of the page (in the menu on a phone)." }),
      PAGE.madeUp ? h("li", { text: "All the documents, names and numbers are made up. The code is public; the case study links to it." }) : null),
    h("h2", { text: "See the evidence" }),
    h("p", {}, h("a", { href: "/report", text: "The test report" }), " shows the pass marks and every test question. ", h("a", { href: $('[data-testid="sample-banner"] a').href, text: "The case study" }), " explains what was built and why."));
}

// ---------------------------------------------------------------- not found
function notFoundScreen() {
  return h("div", { class: "prose" }, h("div", { class: "screen-head" }, h("h1", { text: "Page not found" }), h("p", { class: "help", "data-testid": "help", text: "That address is not part of this sample." })), h("a", { class: "btn primary", href: "/", text: "Go to Ask" }));
}

// ---------------------------------------------------------------- the iPhone's own text size
/** An iPhone's text size setting reaches a page only through Apple's own text styles. Its body style is 17 px at the usual setting, so the page is scaled by how far it is from that: unchanged at the usual size, never smaller, and at most twice, which the layout is tested for. */
function followTextSize() {
  if (!CSS.supports("-webkit-touch-callout", "none")) return;
  const probe = h("span", { "data-text-probe": true });
  probe.style.setProperty("font", "-apple-system-body");
  document.body.append(probe);
  const scale = Math.min(2, Math.max(1, parseFloat(getComputedStyle(probe).fontSize) / 17 || 1));
  probe.remove();
  if (scale > 1) document.documentElement.style.setProperty("font-size", `${Math.round(scale * 100)}%`);
  else document.documentElement.style.removeProperty("font-size");
}

// ---------------------------------------------------------------- start
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.("a[href]");
  if (!a || a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || /^\/(docs|results|api)(\/|$)/.test(url.pathname)) return;
  if (url.pathname === location.pathname && url.hash) return;
  e.preventDefault();
  if (parseRoute(url.pathname).pv) opener = a;
  navigate(url.pathname + url.search, { from: a.dataset.from ?? null, keepScroll: !!parseRoute(url.pathname).pv, focus: !parseRoute(url.pathname).pv });
});
window.addEventListener("popstate", async () => { followHistory(); await render(); window.scrollTo(0, history.state?.scrollY ?? 0); });

followTextSize();
document.addEventListener("visibilitychange", () => { if (!document.hidden) followTextSize(); });
placeFoot();
matchMedia("(max-width: 59.99em)").addEventListener("change", placeFoot);
initTheme();
initMenu();
restoreAnswer();
document.documentElement.dataset.ready = "1";
history.scrollRestoration = "manual";
loadStatus();
render({ focus: false });
