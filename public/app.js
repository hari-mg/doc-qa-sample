// Document Q&A sample (made-up data). One small module, no framework and no build step; every screen is a real path
// (/, /documents, /report, /inbox, /how-it-works, /case-study) so deep links and Back work. Model text is only ever set as text, never as HTML.

import { findRange, lineText, markRects, properNouns, quoteLines, unitsOf, PAGE_W, PAGE_H } from "/geo.js";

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
  case: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 9h8M8 13h8"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  send: '<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
  page: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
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
const NAV = [
  { path: "/", label: "Ask", icon: "ask", screen: "ask" },
  { path: "/documents", label: "Documents", icon: "documents", screen: "documents" },
  { path: "/report", label: "Test report", icon: "report", screen: "report" },
  { path: "/inbox", label: "Staff inbox (demo)", icon: "inbox", screen: "inbox" },
  { path: "/how-it-works", label: "How it works", icon: "how", screen: "how" },
  { path: "/case-study", label: "Case study", icon: "case", screen: "case-study" },
];
const HELP = {
  ask: "Ask the 14 documents of Brightnook Home Services, a made-up appliance repair company. Every answer shows its source page.",
  documents: "The 14 documents behind every answer. Open one to read it page by page.",
  report: "How well the demo does on a fixed set of test questions, against pass marks set before the test.",
  inbox: "Where a hand-off to a person would land. In this demo it only shows your own hand-offs from this browser.",
  how: "A short, plain explanation of what happens to your question, and what this demo will not do.",
  "case-study": "Where the case study for this sample is published.",
};
const MESSAGES = {
  offline: "You're offline. Examples need a connection too.",
  error: "Something went wrong on our side. Try again, or try an example.",
  notInDocs: "The documents don't cover this.",
  handoffLine: "I'll pass this to the support team.",
  demoLine: "In a real deployment this goes to the support team with your conversation. This demo sends nothing and asks for nothing personal.",
  notInDemo: "Not in this demo: sending your request to a real team. In a real deployment, it goes to your inbox or helpdesk.",
};

const state = {
  manifest: null, boxes: null, groups: null, status: null, liveLeft: null,
  view: null,          // what the conversation area shows: working, answer or message
  misses: 0, offer: false, busy: false, lastQuestion: "", draft: "",
};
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
async function loadBlocks() {
  if (state.blocks) return state.blocks;
  const { res, body } = await getJson("/docs/pages.json");
  if (!res.ok || !body) throw new Error("pages");
  return (state.blocks = body);
}
const docById = (id) => state.manifest?.find((d) => d.id === id);
const docTitle = (id) => docById(id)?.title ?? `Document ${id}`;

// ---------------------------------------------------------------- shell: nav, theme, status
function buildNav() {
  const nav = $("#nav");
  for (const item of NAV) nav.append(h("a", { class: "nav-item", href: item.path, "data-testid": "nav-item", "data-screen": item.screen }, icon(item.icon, { "data-testid": "nav-icon" }), h("span", { text: item.label })));
}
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
  if (s.state === "paused") return { text: "Paused: live questions are back at 00:00 UTC", level: "warn", label: "Demo status" };
  if (s.state === "standby") return { text: "Standby model in use", level: "warn", label: "Demo status" };
  if (!s.checked_at) return { text: "", level: "none", label: "Daily self-check" }; // nothing is shown until a first check has run
  const hours = (Date.now() - new Date(s.checked_at).getTime()) / 3_600_000;
  if (hours >= 48) return { text: `The daily self-check has not reported for ${Math.floor(hours / 24)} days`, level: "warn", label: "Daily self-check" };
  const ago = hours < 1 ? "less than an hour ago" : `${Math.round(hours)} h ago`;
  return s.check_ok === false ? { text: `Checked ${ago}: not working`, level: "bad", label: "Daily self-check" } : { text: `Checked ${ago}: working`, level: "ok", label: "Daily self-check" };
}
async function loadStatus() {
  try {
    const { res, body } = await getJson("/api/status");
    state.status = res.ok ? body : null;
  } catch { state.status = null; }
  if (state.status && typeof state.status.live_left === "number") state.liveLeft = state.status.live_left;
  const line = $('[data-testid="status-line"]');
  const d = describeStatus(state.status);
  line.textContent = d.text;
  line.dataset.state = d.level;
  $('[data-testid="status-label"]').textContent = d.label;
  $('[data-testid="status-block"]').hidden = d.level === "none";
  const banner = $('[data-testid="standby-banner"]');
  if (state.status?.state === "standby") {
    banner.textContent = `Running on the standby model since ${state.status.standby_since ? dateOnly(state.status.standby_since) : "today"}; saved answers and the report come from the main model`;
    banner.hidden = false;
  } else banner.hidden = true;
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
  if (path === "/case-study") return { screen: "case-study" };
  return { screen: "notfound" };
}
const SCREEN_TITLES = { ask: "Ask", documents: "Documents", report: "Test report", inbox: "Staff inbox (demo)", how: "How it works", "case-study": "Case study", notfound: "Page not found" };

function navigate(url, { from = null, replace = false, keepScroll = false, focus = true } = {}) {
  const target = new URL(url, location.href);
  history.replaceState({ ...(history.state ?? {}), scrollY: window.scrollY }, "");
  history[replace ? "replaceState" : "pushState"]({ from, pv: !!parseRoute(target.pathname).pv }, "", target.pathname + target.search);
  return render({ fresh: true, keepScroll, focus });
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
  document.title = `${route.pv && screen !== "ask" ? "Page view" : SCREEN_TITLES[screen]} - Brightnook Q&A (sample project)`;
  await updatePageView(route.pv ?? null, hl);
}

async function mount(screen, route) {
  const main = $("#main");
  // Two content widths: reading pages (a column of prose) and data pages (cards, tables, the question box)
  main.dataset.width = screen === "how" || screen === "case-study" || screen === "notfound" ? "read" : "data";
  main.replaceChildren(h("p", { class: "loading muted", text: "Loading…" }));
  const build = { ask: askScreen, documents: documentsScreen, report: () => reportScreen(route.run), inbox: inboxScreen, how: howScreen, "case-study": caseStudyScreen, notfound: notFoundScreen }[screen];
  const node = await build();
  main.replaceChildren(screen === "ask" ? node : h("div", { class: "wrap" }, node));
}

function head(screen, title) {
  return h("div", { class: "screen-head" }, h("h1", { text: title }), h("p", { class: "help", "data-testid": "help", text: HELP[screen] ?? "" }));
}

// ---------------------------------------------------------------- Ask
const GROUP_ORDER = ["Answered with a source", "Not in the documents", "Talk to a person"];
async function askScreen() {
  const root = h("div", { class: "ask", id: "ask-root" });
  // The band is the counter: the heading, one line of help and, while nothing has been answered, the question box. Once an answer shows the box moves to the bottom as a pinned bar.
  const band = h("section", { class: "band", "aria-label": "Ask a question" }, h("div", { class: "wrap", id: "band-wrap" },
    h("h1", { text: "Ask about a repair, a price or an error code" }), h("p", { class: "help", "data-testid": "help", text: HELP.ask }), h("p", { class: "inside", id: "inside", "data-testid": "inside" }), composer()));
  // The examples fold away once an answer is showing, so the pinned question box never sits on top of half a card; one tap on the summary opens them again.
  const examples = h("details", { class: "examples", id: "examples" }, h("summary", { text: "Try an example" }), h("div", { id: "example-groups", class: "example-groups" }));
  examples.open = !state.view;
  examples.addEventListener("toggle", () => { state.examplesOpen = examples.open; });
  const body = h("div", { class: "ask-body" }, h("div", { class: "wrap" },
    h("div", { id: "conversation", class: "conversation", "aria-live": "polite" }),
    examples,
    // The notes sit after the examples, in the normal flow: inside the sticky box they took half of a phone screen.
    h("div", { class: "composer-notes", id: "composer-notes" },
      h("p", { "data-testid": "one-question-hint", text: "Each question is answered on its own: the demo does not remember your earlier questions." }),
      h("p", { "data-testid": "live-left", id: "live-left" }),
      h("p", { "data-testid": "privacy-line", text: "Questions are kept for 30 days to improve this demo. Please don't type personal details." }))));
  root.append(band, body);
  queueMicrotask(async () => {
    const [, docs] = await Promise.all([loadExamples(), loadManifest().catch(() => null)]);
    const inside = $("#inside");
    if (inside && docs) {
      const pages = docs.reduce((n, d) => n + d.pages, 0), replaced = docs.filter((d) => d.superseded_by).length;
      inside.textContent = `Inside: ${docs.length} documents, ${pages} pages${replaced ? `, ${replaced === 1 ? "one" : replaced} replaced by a newer version` : ""}.`;
    }
    refreshConversation(); loadStatus();
  });
  refreshConversation();
  renderExamples();
  refreshComposer();
  return root;
}

async function loadExamples() {
  if (state.groups) return;
  try {
    const { res, body } = await getJson("/api/examples");
    if (res.ok && body?.groups) state.groups = body.groups;
  } catch {}
  renderExamples();
}
/** "DW-400" must never break across two lines: a non-breaking hyphen keeps a model name whole on a narrow chip. */
const nbHyphen = (s) => s.replace(/(?<=[A-Za-z])-(?=\d)/g, "\u2011");
function renderExamples() {
  const box = $("#example-groups");
  if (!box) return;
  if (!state.groups) { box.replaceChildren(...[0, 1, 2].map(() => h("div", { class: "skeleton", "aria-hidden": "true" }))); return; }
  const groups = [...state.groups].sort((a, b) => GROUP_ORDER.indexOf(a.label) - GROUP_ORDER.indexOf(b.label));
  box.replaceChildren(...groups.map((g) => h("div", { class: "group", role: "group", "aria-label": g.label }, h("h3", { text: g.label }),
    ...g.items.map((item) => h("div", { class: "example-row" },
      h("button", { type: "button", class: "btn example", "data-testid": "example", "data-group": g.label, disabled: state.busy, onclick: () => tapExample(item) }, nbHyphen(item.question)))))));
}

function composer() {
  const textarea = h("textarea", { id: "q", "data-testid": "question-input", rows: "2", maxlength: "300", placeholder: "For example: how long is a quote valid?", autocomplete: "off", onfocus: () => requestAnimationFrame(() => $("#composer")?.scrollIntoView({ block: "nearest" })), oninput: () => { state.draft = textarea.value; refreshComposer(); }, onkeydown: (e) => {
    if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) { e.preventDefault(); form.requestSubmit(); }
  } });
  textarea.value = state.draft;
  // The box is pinned (sticky) only while an answer is showing, and never because of focus: pinning on focus moved the box between a tap and its release and made taps on Ask miss on WebKit.
  const form = h("form", { class: "composer", id: "composer", onsubmit: (e) => { e.preventDefault(); const q = textarea.value.trim(); if (q) askLive(q, { fromBox: true }); } },
    h("label", { for: "q", text: "Your question" }),
    textarea,
    h("div", { class: "composer-row" },
      h("span", { class: "small muted chars", id: "chars" }),
      h("button", { type: "submit", class: "btn primary", "data-testid": "ask-button", id: "ask-button" }, icon("send"), "Ask")),
  );
  return form;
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
  root.style.setProperty("--topbar-h", t && getComputedStyle(t).position === "sticky" ? `${t.offsetHeight}px` : "0px");
}
const sizeWatcher = typeof ResizeObserver === "function" ? new ResizeObserver(measureSizes) : null;
window.addEventListener("resize", measureSizes);
function watchSizes() { sizeWatcher?.disconnect(); for (const el of [$("#composer"), $(".topbar")]) if (el) sizeWatcher.observe(el); measureSizes(); }
function refreshComposer() {
  watchSizes();
  const box = $("#q"), button = $("#ask-button"), chars = $("#chars"), left = $("#live-left");
  if (!box) return;
  chars.textContent = `${box.value.length} of 300 characters`;
  button.disabled = state.busy || box.value.trim() === "";
  box.disabled = false;
  left.textContent = typeof state.liveLeft === "number" ? `${state.liveLeft} live ${state.liveLeft === 1 ? "question" : "questions"} left today. Examples are free.` : "Live questions are limited each day. Examples are free.";
  for (const b of document.querySelectorAll('[data-testid="example"], [data-testid="ask-live"]')) b.disabled = state.busy;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function askLive(question, { fromBox = false } = {}) {
  if (state.busy) return;
  state.busy = true; state.lastQuestion = question;
  let step = 0;
  state.view = { kind: "working", question, step };
  refreshConversation(); refreshComposer(); scrollToAnswer();
  const timer = setTimeout(() => { if (state.view?.kind === "working") { state.view = { ...state.view, step: 1 }; refreshConversation(); } }, 1500);
  try {
    const { res, body } = await getJson("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, session_id: sessionId(), live: true }) });
    if (typeof body?.live_left === "number") state.liveLeft = body.live_left;
    if (res.ok && body?.status) {
      state.misses = body.status === "not_in_documents" ? state.misses + 1 : 0;
      state.offer = state.misses >= 2;
      state.view = { kind: "answer", question, status: body.status, parts: body.parts ?? [], message: body.message ?? null, saved: null };
      if (fromBox) { state.draft = ""; const q = $("#q"); if (q) q.value = ""; }
    } else if (res.status === 429 || res.status === 503) {
      state.view = { kind: "message", variant: "limit", message: body?.message ?? "Live questions are paused for today. The examples still work.", retry: false };
      if (res.status === 503) loadStatus();
    } else {
      state.view = { kind: "message", variant: "error", message: body?.message ?? MESSAGES.error, retry: true };
    }
  } catch {
    state.view = { kind: "message", variant: "offline", message: MESSAGES.offline, retry: true };
  } finally { clearTimeout(timer); state.busy = false; }
  refreshConversation(); refreshComposer();
  scrollToAnswer(); keepFocus();
}

async function tapExample(item) {
  if (state.busy) return;
  const saved = item.saved;
  if (saved.status === "handoff") {
    state.busy = true; refreshComposer();
    try {
      const { res } = await getJson("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sessionId(), example_id: item.id }) });
      if (!res.ok) throw new Error("handoff");
    } catch {
      state.busy = false;
      state.view = { kind: "message", variant: navigator.onLine ? "error" : "offline", message: navigator.onLine ? MESSAGES.error : MESSAGES.offline, retry: false };
      refreshConversation(); refreshComposer();
      return;
    }
    state.busy = false;
  }
  state.view = { kind: "answer", question: item.question, status: saved.status, parts: saved.parts, message: saved.message ?? null, saved: { model: saved.model, date: saved.release_date } };
  state.offer = false;
  refreshConversation(); refreshComposer(); scrollToAnswer(); keepFocus();
}

async function handOffTyped(question) {
  if (state.busy) return;
  state.busy = true; refreshComposer();
  try {
    const { res, body } = await getJson("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sessionId(), question }) });
    state.view = res.ok ? { kind: "answer", question, status: "handoff", parts: [], message: null, saved: null } : { kind: "message", variant: "error", message: body?.message ?? MESSAGES.error, retry: false };
    if (res.ok) { state.offer = false; state.misses = 0; }
  } catch { state.view = { kind: "message", variant: "offline", message: MESSAGES.offline, retry: false }; }
  state.busy = false;
  refreshConversation(); refreshComposer(); scrollToAnswer(); keepFocus();
}

async function acceptOffer() {
  if (state.busy) return;
  state.busy = true; refreshComposer();
  try {
    const { res, body } = await getJson("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sessionId() }) });
    if (res.ok) {
      state.misses = 0; state.offer = false;
      state.view = { kind: "answer", question: state.lastQuestion, status: "handoff", parts: [], message: null, saved: null };
    } else state.view = { kind: "message", variant: "error", message: body?.message ?? MESSAGES.error, retry: false };
  } catch { state.view = { kind: "message", variant: "offline", message: MESSAGES.offline, retry: false }; }
  state.busy = false;
  refreshConversation(); refreshComposer(); scrollToAnswer(); keepFocus();
}

/** Keyboard focus must not fall to the page when the button that was pressed is disabled while a question runs. */
function keepFocus() {
  const a = document.activeElement;
  if (a && a !== document.body && !a.disabled) return;
  $('[data-testid="answer"]')?.focus({ preventScroll: true });
}
function scrollToAnswer() {
  const el = $('[data-testid="answer"]') ?? $("#conversation > *");
  if (!el) return;
  const r = el.getBoundingClientRect(), room = window.innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--composer-h")) || 0);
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
  const q = $("#q");
  if (q) q.placeholder = answering ? "Ask another question" : "For example: how long is a quote valid?";
  $(".band")?.classList.toggle("compact", answering);
}
function refreshConversation() {
  const box = $("#conversation");
  if (!box) return;
  const v = state.view;
  box.replaceChildren(...(v ? [viewNode(v)] : []));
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
}
function viewNode(v) {
  if (v.kind === "working") {
    return h("div", { class: "steps", "data-testid": "step-text" }, h("span", { class: "dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), v.step === 0 ? "Searching the documents…" : "Writing the answer…");
  }
  if (v.kind === "message") {
    const testid = v.variant === "limit" ? "limit-message" : v.variant === "offline" ? "offline-message" : "error-message";
    return h("div", { class: `message ${v.variant === "limit" ? "limit" : "error"}`, "data-testid": testid, role: "alert" }, h("p", { text: v.message }),
      v.retry ? h("button", { type: "button", class: "btn", "data-testid": "retry", onclick: () => askLive(state.lastQuestion) }, "Try again") : null);
  }
  return answerNode(v);
}

/** The source card the visitor is looking at (a tapped [n] chip, or the page that is open) is marked active. */
const sourceKey = (s) => `${s.doc_id}:${s.page}:${s.quote}`;
function applyActive() { for (const el of $$(".source")) { const on = !!state.activeSource && el.dataset.key === state.activeSource; el.dataset.active = String(on); if (on) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); } }
function showSource(s) {
  state.activeSource = sourceKey(s);
  applyActive();
  const card = $$(".source").find((el) => el.dataset.key === state.activeSource);
  card?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function answerNode(v) {
  const label = { answered: "Answered, with sources", not_in_documents: "Not in the documents", handoff: "Talk to a person" }[v.status] ?? v.status;
  const article = h("article", { class: "answer", "data-testid": "answer", "aria-label": "Answer", tabindex: "-1" },
    h("p", { class: "asked" }, "You asked: ", h("q", { text: v.question })),
    h("span", { class: "badge", "data-testid": "answer-status", "data-status": v.status, text: label }));
  if (v.status === "answered") {
    const sources = [];
    const text = h("div", { class: "answer-text" });
    for (const part of v.parts) {
      const marks = [];
      for (const c of part.citations ?? []) {
        let i = sources.findIndex((s) => s.doc_id === c.doc_id && s.page === c.page && s.quote === c.quote);
        if (i < 0) { sources.push(c); i = sources.length - 1; }
        marks.push(i + 1);
      }
      text.append(h("p", {}, part.text, ...[...new Set(marks)].map((n) => h("button", { type: "button", class: "cite-mark", "data-testid": "cite-mark", "aria-label": `Show source ${n}`, onclick: () => showSource(sources[n - 1]), text: String(n) }))));
    }
    const aside = h("aside", { class: "handoff-aside", "data-testid": "handoff-aside", "aria-label": "Not what you needed?" },
      h("h2", { text: "Not what you needed?" }),
      h("p", { text: "Pass your question to the support team. Nothing is sent in this demo." }),
      h("button", { type: "button", class: "btn", onclick: () => handOffTyped(v.question) }, "Talk to a person"));
    const layout = h("div", { class: "answer-layout" }, text, aside);
    article.append(layout);
    layout.append(h("section", { class: "sources" }, h("h2", { text: "Sources" }),
      h("ol", {}, ...sources.map((s) => {
        const old = !!docById(s.doc_id)?.superseded_by;
        return h("li", { class: `source${old ? " old" : ""}`, "data-testid": "source", "data-key": sourceKey(s), "data-doc": String(s.doc_id), "data-page": String(s.page), "data-active": "false" },
          h("div", { class: "source-head" }, h("span", { class: "source-n", "aria-hidden": "true", text: String(sources.indexOf(s) + 1) }), h("span", { class: "source-doc", "data-testid": "source-doc", text: docTitle(s.doc_id) }), h("span", { class: `tag${old ? " replaced" : ""}`, text: old ? "Replaced" : "In force" }), h("span", { class: "source-page", "data-testid": "source-page", text: `Page ${s.page} of ${docById(s.doc_id)?.pages ?? "?"}` }),
            h("a", { class: "btn source-link", "data-testid": "source-link", "data-from": "ask", href: pageHref(s.doc_id, s.page, s.quote) }, icon("page", { width: 16, height: 16 }), `Open page ${s.page}`)),
          h("div", { class: "source-body" }, h("blockquote", { class: "source-quote", "data-testid": "source-quote", "data-doc": String(s.doc_id), "data-page": String(s.page) }, h("span", { class: "qcell", text: s.quote }))));
      }))));
  } else if (v.status === "not_in_documents") {
    const count = state.manifest?.length ?? 14;
    article.append(h("div", { class: "notice warn", "data-testid": "not-in-docs" },
      h("p", {}, h("strong", { text: MESSAGES.notInDocs })),
      h("p", {}, `I looked in the ${count} documents for `, h("q", { text: v.question }), "."),
      h("p", { text: state.offer ? "You can rephrase your question, or let me pass this to a person." : "You can rephrase your question, or talk to a person." }),
      state.offer ? null : h("button", { type: "button", class: "btn", onclick: () => handOffTyped(v.question) }, "Talk to a person")));
    if (state.offer) article.append(h("div", { class: "notice soft", "data-testid": "offer-person" },
      h("p", { text: "That is two questions in a row that the documents do not answer. Would you like me to pass this to a person?" }),
      h("button", { type: "button", class: "btn primary", "data-testid": "offer-accept", onclick: acceptOffer }, "Yes, pass it to a person")));
  } else if (v.status === "handoff") {
    article.append(h("div", { class: "notice soft handoff", "data-testid": "handoff-card" },
      h("h2", { text: MESSAGES.handoffLine }),
      h("p", { text: MESSAGES.demoLine }),
      h("p", { class: "not-in-demo", "data-testid": "not-in-demo", text: MESSAGES.notInDemo }),
      h("a", { class: "btn", href: "/inbox" }, icon("inbox", { width: 18, height: 18 }), "See it in the Staff inbox (demo)")));
  }
  if (v.saved) {
    // Plain words. A release date and model are named only once a release run has written them: until then the answers are written by hand for the demo (model "saved-answer"), and saying they were saved from a release or produced by the pipeline would not be true.
    const fromRelease = v.saved.model !== "saved-answer";
    article.append(h("div", { class: "saved-line" }, h("p", { class: "saved-note", "data-testid": "saved-note", text: fromRelease ? `Example answer, saved from the ${v.saved.date} release (${SAVED_MODEL_NAMES[v.saved.model] ?? v.saved.model}). It did not use one of your live questions.` : (v.status === "answered" ? "Example answer written for this demo. Its quotes are checked against the pages." : "Example answer written for this demo.") }),
      h("button", { type: "button", class: "btn ask-live", "data-testid": "ask-live", disabled: state.busy, onclick: () => askLive(v.question) }, "Ask this live")));
  }
  fillQuotes(article);
  return article;
}
/** A quote from a table is shown as the page prints it: one line for each row, a highlighted chip for each cell (the first paint shows the quote as given). */
function quoteNode(lines, names) {
  // Cells of one row are one marked run: the first cell, a colon, the rest set apart by commas (display only; see lineText in geo.js).
  return lines.map((cells) => h("span", { class: "qline" }, h("span", { class: "qcell", text: lineText(cells, names) })));
}
async function fillQuotes(root) {
  const quotes = $$("[data-testid=source-quote]", root);
  if (!quotes.length) return;
  try {
    const pages = await loadBlocks();
    const names = (state.names ??= properNouns(pages));
    for (const q of quotes) {
      const blocks = (pages[q.dataset.doc] ?? [])[Number(q.dataset.page) - 1];
      const lines = blocks ? quoteLines(blocks, q.textContent) : null;
      if (lines?.length) q.replaceChildren(...quoteNode(lines, names));
    }
  } catch { /* the quote stays as it was given */ }
}
/** The label a saved answer shows for the model that wrote it: the working model in plain words (the adapter's own label never reaches a visitor). */
const SAVED_MODEL_NAMES = { "claude-code:sonnet": "Claude Sonnet 5.5" };
const talkExample = () => state.groups?.flatMap((g) => g.items).find((i) => i.saved.status === "handoff") ?? { id: "ex-talk-person", question: "I want to talk to a person.", saved: { status: "handoff", parts: [], model: "saved-answer", release_date: "2026-12-13" } };
const pageHref = (doc, page, quote) => `/documents/${doc}/${page}${quote ? `?hl=${encodeURIComponent(quote)}` : ""}`;

// ---------------------------------------------------------------- Documents
async function documentsScreen() {
  const root = h("div", { class: "documents" }, head("documents", "Documents"));
  const list = h("ul", { class: "doc-list" }, ...[0, 1, 2, 3, 4, 5].map(() => h("li", {}, h("div", { class: "skeleton", "aria-hidden": "true" }))));
  root.append(list);
  try {
    const docs = await loadManifest();
    list.replaceChildren(...docs.map((d) => h("li", {}, h("a", { class: "doc-row", href: `/documents/${d.id}/1`, "data-testid": "doc-row" },
      h("span", { class: "doc-title" }, d.title, d.superseded_by ? h("span", { class: "tag replaced", text: "Replaced" }) : null),
      h("span", { class: "doc-meta", text: `For ${d.audience}, version ${d.version}${d.superseded_by ? `, replaced by ${docTitle(d.superseded_by)}` : ""}` }),
      h("span", { class: "doc-pages" }, `${d.pages} ${d.pages === 1 ? "page" : "pages"}`, icon("right", { width: 16, height: 16, class: "chev" }))))));
  } catch { list.replaceChildren(h("li", {}, h("div", { class: "message error", "data-testid": "error-message", text: MESSAGES.error }))); }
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
    if (b.t === "h") return h("h4", {}, ...piece(b.text));
    if (b.t === "ul" || b.t === "ol") return h(b.t, {}, ...b.items.map((i) => h("li", {}, ...piece(i))));
    if (b.t === "table") return h("table", {}, ...b.rows.map((r, ri) => h("tr", {}, ...r.map((c) => h(b.head && ri === 0 ? "th" : "td", {}, ...piece(c))))));
    return h("p", {}, ...piece(b.text));
  });
  return { nodes, marked };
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
  if (!pv) {
    state.activeSource = null; applyActive();
    if (!panel.hidden) { panel.hidden = true; panel.replaceChildren(); workspace.classList.remove("has-pageview"); syncSheetInert(); opener?.focus?.(); opener = null; }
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
  const titleBox = h("div", { class: "pv-title", tabindex: "-1", id: "pv-title" }, h("strong", { title: doc ? doc.title : "", text: doc ? doc.title : "Page view" }));
  const head = h("div", { class: "pv-head" }, closeBtn, titleBox);
  if (!valid) {
    panel.replaceChildren(head, h("div", { class: "pv-scroll" }, h("p", { class: "message", text: doc ? `There is no such page in this document: it has ${doc.pages} pages.` : "There is no such page: that document does not exist." }), h("a", { class: "btn", href: "/documents" }, "Back to the documents")));
    return;
  }
  const scroll = h("div", { class: "pv-scroll", tabindex: "0", role: "region", "aria-label": "The printed page and its text" });
  const prev = h("button", { type: "button", class: "btn", "data-testid": "page-prev", disabled: pv.page <= 1, onclick: () => go(pv.page - 1) }, icon("left", { width: 18, height: 18 }), "Previous");
  const next = h("button", { type: "button", class: "btn", "data-testid": "page-next", disabled: pv.page >= doc.pages, onclick: () => go(pv.page + 1) }, "Next", icon("right", { width: 18, height: 18 }));
  const pdf = h("a", { class: "btn pv-pdf", "data-testid": "open-pdf", href: `/${doc.pdf_path}#page=${pv.page}`, target: "_blank", rel: "noopener", "aria-label": "Open the original PDF (new tab)" }, icon("external", { width: 18, height: 18 }), h("span", { class: "pdf-label", "aria-hidden": "true", text: "PDF" }));
  const text = h("div", { class: "page-text", "data-testid": "page-text", role: "region", "aria-label": "Text of this page" }, h("span", { class: "muted", text: "Loading the text…" }));
  head.append(pdf); // Back, the title and the PDF link share one row; Previous and Next sit below the text
  const nav = h("div", { class: "pv-nav" }, prev, h("span", { class: "pv-progress", "data-testid": "page-progress", text: `Page ${pv.page} of ${doc.pages}` }), next);
  // The slip says which page this is; the real printed page follows, with the quoted lines marked; the text of the page comes last.
  const replaced = !!doc.superseded_by;
  const slip = h("div", { class: "page-slip", "data-testid": "page-slip" },
    h("span", { class: "slip-title", text: doc.title }),
    h("span", { class: "slip-meta" }, h("span", { text: `Page ${pv.page} of ${doc.pages}` }), h("span", { text: `Version ${doc.version}` }), h("span", { class: `tag${replaced ? " replaced" : ""}`, text: replaced ? "Replaced" : "In force" })),
    hl ? h("p", { class: "slip-quote", id: "slip-quote" }, h("span", { class: "qcell", text: hl })) : null);
  const image = h("img", { class: "page-image", "data-testid": "page-image", src: `/docs/pages/${pv.doc}-${pv.page}.jpg`, width: String(PAGE_W), height: String(PAGE_H), alt: `A picture of page ${pv.page} of ${doc.title}, as printed` });
  const paper = h("div", { class: "paper" }, image);
  const zoomButton = h("button", { type: "button", class: "btn page-zoom", "data-testid": "page-zoom", "aria-label": "Enlarge the page to read the small print" }, icon("enlarge", { width: 18, height: 18 }), "Enlarge the page");
  scroll.append(slip,
    h("div", { class: "table-top" }, paper, zoomButton),
    h("div", {}, h("p", { class: "page-text-label", text: hl ? "The text of this page, with the quoted passage highlighted" : "The text of this page" }), text));
  panel.replaceChildren(head, scroll, nav);
  syncChrome();
  try {
    const [pages, geo] = await Promise.all([loadBlocks(), loadGeo().catch(() => null)]);
    const blocks = (pages[String(pv.doc)] ?? [])[pv.page - 1] ?? [];
    const { nodes, marked: mark } = renderBlocks(blocks, hl);
    text.replaceChildren(...nodes);
    const lines = hl ? quoteLines(blocks, hl) : null;
    if (lines?.length) $("#slip-quote")?.replaceChildren(...quoteNode(lines, (state.names ??= properNouns(pages))));
    const rects = hl && geo ? markRects(blocks, (geo[String(pv.doc)] ?? [])[pv.page - 1], hl) : [];
    paintHits(paper, rects);
    zoomButton.onclick = () => openZoom({ title: doc.title, page: pv.page, doc: pv.doc, rects, opener: zoomButton });
    // One scroll region: the panel. The buttons sit above it and never scroll away; the panel scrolls once, to bring the marked lines of the printed page into view when they are not already.
    const first = $(".hit", paper);
    if (first) requestAnimationFrame(() => {
      const view = scroll.getBoundingClientRect(), at = first.getBoundingClientRect();
      if (at.top < view.top || at.bottom > view.bottom) scroll.scrollTop += at.top - view.top - scroll.clientHeight / 3;
    });
    else if (hl) text.prepend(h("p", { class: "small muted", text: mark ? "The quoted passage is marked in the text of this page." : "The quoted passage could not be marked on this page; the text is shown as printed." }));
  } catch { text.replaceChildren(h("span", { text: "The text of this page could not be loaded." })); }
  if (!wasOpen) titleBox.focus({ preventScroll: true });
}
/** The marked lines, as rectangles in percent of the page picture, so they follow it at any size. */
function paintHits(paper, rects) {
  for (const old of $$(".hit", paper)) old.remove();
  for (const r of rects) {
    const hit = h("span", { class: "hit", "data-testid": "page-hit", "aria-hidden": "true" });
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
  paintHits(paper, rects);
  const scroller = h("div", { class: "zoom-scroll", tabindex: "0", role: "region", "aria-label": "The enlarged page" }, paper);
  const close = h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, icon("close", { width: 18, height: 18 }), "Close");
  dialog.append(h("div", { class: "zoom-head" }, h("strong", { text: `${title}, page ${page}` }), close), scroller);
  dialog.addEventListener("close", () => { dialog.remove(); openerEl?.focus?.(); });
  document.body.append(dialog);
  dialog.showModal();
  const first = $(".hit", paper);
  if (first) requestAnimationFrame(() => { const area = scroller.getBoundingClientRect(), at = first.getBoundingClientRect(); scroller.scrollTop += at.top - area.top - scroller.clientHeight / 3; scroller.scrollLeft += at.left - area.left - 24; });
  close.focus();
}

// ---------------------------------------------------------------- Test report
const MODEL_NAMES = { "claude-code:sonnet": "Claude Sonnet 5.5 (working model)", "workers-ai:@cf/google/gemma-4-26b-a4b-it": "Gemma 4 26B (free demo model)" };
const modelName = (m) => (String(m).startsWith("fake") ? "Stand-in model (no real model)" : MODEL_NAMES[m] ?? String(m));
/** The working model is the one whose answers the report scores (D-63); the free demo model's run sits beside it. */
const isWorking = (m) => String(m).startsWith("claude-code");
/** Marks that describe the live app and its free model (log rows, cost, speed): a working-model run does not measure them. */
const DEMO_MARK = /complete log row|Median cost|answer time/;
const RUN_LABEL = (r) => `${formatTime(r.time_utc)}, ${modelName(r.model)}`;
async function reportScreen(runId) {
  const root = h("div", { class: "report" }, head("report", "Test report"));
  let index = null;
  try { const { res, body } = await getJson("/results/index.json"); if (res.ok && Array.isArray(body) && body.length) index = body; } catch {}
  if (!index) {
    root.append(h("div", { class: "card", "data-testid": "no-runs" }, h("h2", { text: "No test runs yet" }), h("p", { class: "muted", text: "The first run is published here before launch. Each run is the whole test set, scored by code, with its pass marks beside it." })));
    return root;
  }
  const entry = index.find((r) => r.id === runId) ?? (runId ? null : index.find((r) => r.release && isWorking(r.model)) ?? index[0]);
  if (!entry) { root.append(h("div", { class: "message error", "data-testid": "error-message" }, h("p", { text: "There is no test run with that address." }), h("a", { class: "btn", href: "/report" }, "See the latest run"))); return root; }
  let report = null;
  try { const { res, body } = await getJson(`/results/${entry.id}.json`); if (res.ok && body?.marks) report = body; } catch {}
  if (!report) { root.append(h("div", { class: "message error", "data-testid": "error-message", text: MESSAGES.error })); return root; }
  const m = report.meta;
  const dev = !m.release;
  const standIn = dev && String(m.model).startsWith("fake");
  if (dev) root.append(h("div", { class: "notice warn", "data-testid": "run-note" },
    h("p", {}, h("strong", { text: "A development run, not the release result. " }), String(m.model).startsWith("fake")
      ? "The stand-in model, which never answers, took every question through the real pipeline. It shows that the test harness and these screens work, not how good the answers are. The release run on the real model replaces it before launch."
      : "It used the development set, not the held-out set, so it is not the number to quote.")));
  const when = formatTime(m.time_utc);
  const qs = `${report.results.length} ${m.split === "held_out" ? "held-out" : "development"} questions, ${m.runs_per_question} ${m.runs_per_question === 1 ? "run" : "runs"} each`;
  root.append(h("p", { class: "run-summary", "data-testid": "run-summary" }, h("strong", { text: modelName(m.model) }), `, ${qs}, run on ${when}`));
  const working = !dev && isWorking(m.model);
  if (!dev) root.append(h("p", { class: "small muted", "data-testid": "run-role", text: working
    ? "This is the working model, the one whose answers are scored here. The live demo runs a free model, Gemma 4; its run on the same questions is in the run history, and it supplies the log, cost and speed marks."
    : "This is the live demo's free model, Gemma 4, on the same questions as the working model's run. It supplies the log, cost and speed marks that describe the demo." }));
  root.append(h("details", { class: "card run-meta", "data-testid": "run-meta" }, h("summary", { text: "Run details" }),
    h("dl", {}, ...[["Model", modelName(m.model)], ["Questions", qs], ["Dataset version", m.dataset_version], ["Prompt version", m.prompt_version], ["Code version", m.git_commit], ["Judge", m.judge], ["Prices as of", m.price_table_date], ["Run on", when]]
      .map(([k, v]) => h("div", {}, h("dt", { text: k }), h("dd", { text: String(v) }))))));
  const scored = working ? report.marks.filter((k) => !DEMO_MARK.test(k.name)) : report.marks;
  root.append(h("h2", { text: standIn ? "Pass marks (a stand-in model, so these say nothing about quality)" : working ? (scored.every((k) => k.pass) ? "Every answer mark is met" : "Not every answer mark is met") : report.all_pass ? "Every pass mark is met" : "Not every pass mark is met" }));
  root.append(h("table", { class: "marks", "data-testid": "marks-table" }, h("caption", { text: "Seven pass marks, set before any run. A failed one is shown, not hidden." }),
    h("thead", {}, h("tr", {}, ...["Pass mark", "This run", "Bar to meet", "Result"].map((t) => h("th", { scope: "col", text: t })))),
    h("tbody", {}, ...report.marks.map((k) => { const elsewhere = working && DEMO_MARK.test(k.name); return h("tr", { "data-testid": "mark-row", "data-pass": String(k.pass) },
      h("td", { "data-label": "Pass mark", text: k.name }),
      h("td", { "data-label": "This run", text: elsewhere ? "Measured on the demo run" : k.counts && k.counts !== k.value ? `${k.value} (${k.counts})` : k.value }),
      h("td", { "data-label": "Bar to meet", text: k.bar }),
      // A stand-in model never answers, so a "Met" for time, cost or refusals would mean nothing: only a failure is shown as a result.
      h("td", { "data-label": "Result" }, elsewhere ? h("span", { class: "pill neutral", text: "See the demo run" }) : standIn && k.pass ? h("span", { class: "pill neutral", text: "Not meaningful here" }) : h("span", { class: `pill ${standIn ? "neutral" : k.pass ? "pass" : "fail"}` }, standIn ? null : icon(k.pass ? "check" : "cross"), k.pass ? "Met" : "Not met"))); }))));
  if (!working) root.append(h("p", { class: "small muted", "data-testid": "neurons-note", text: `Neurons are Cloudflare's unit for pricing AI model use. About 1,000 Neurons cost US$${m.usd_per_1000_neurons ?? 0.011} on the paid plan, and the free plan allows 10,000 a day.` }));
  const only = h("input", { type: "checkbox", id: "failed-only", "data-testid": "failed-only" });
  const body = h("tbody", {});
  const paint = () => body.replaceChildren(...report.results.filter((r) => !only.checked || !r.pass).map((r) => {
    const run = r.runs[0] ?? {};
    const cited = (run.cited ?? []).map(pageName);
    return h("tr", { "data-testid": "result-row", "data-pass": String(r.pass) },
      h("td", { "data-label": "ID", text: r.id }),
      h("td", { class: "q", "data-label": "Question" }, r.question, h("p", { class: "result-note", text: r.type.replace(/_/g, " ") })),
      h("td", { class: "ans", "data-label": "Answer", text: run.answer || (run.status === "handoff" ? "Offered a person." : "—") }),
      h("td", { "data-label": "Cited page", text: cited.length ? cited.join("; ") : "—" }),
      h("td", { "data-label": "Result" }, h("span", { class: `pill ${standIn ? "neutral" : r.pass ? "pass" : "fail"}` }, standIn ? null : icon(r.pass ? "check" : "cross"), r.pass ? "Passed" : standIn ? "No answer" : "Failed"), h("p", { class: "result-note", text: `${r.passed_runs} of ${r.runs.length} ${r.runs.length === 1 ? "run" : "runs"}` })));
  }));
  only.addEventListener("change", paint); paint();
  root.append(h("div", { class: "toolbar" }, h("h2", { text: "Every question" }),
    h("label", { class: "check", for: "failed-only" }, only, "Show failed questions only"),
    h("a", { class: "btn", "data-testid": "download-json", href: `/results/${entry.id}.json`, download: `results-${entry.id}.json` }, "Download the raw results (JSON)")),
    h("table", { class: "marks results", "data-testid": "results-table" }, h("thead", {}, h("tr", {}, ...["ID", "Question", "Answer", "Cited page", "Result"].map((t) => h("th", { scope: "col", text: t })))), body));
  const measures = Object.entries(report.measures ?? {});
  if (measures.length) root.append(h("details", { class: "measures" }, h("summary", { text: "More measures from this run" }),
    h("dl", {}, ...measures.flatMap(([k, v]) => [h("dt", { text: k.replace(/_/g, " ") }), h("dd", { text: v && typeof v === "object" ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join("; ") : String(v) })]))));
  if (index.length > 1) root.append(h("h2", { text: "Run history" }), h("ul", { class: "doc-list" }, ...index.map((r) => h("li", {}, h("a", { class: "doc-row", href: `/report/${r.id}` }, h("span", { class: "doc-title", text: RUN_LABEL(r) }), h("span", { class: "doc-meta", text: r.release && isWorking(r.model) ? (r.answer_pass ? "Every answer mark met" : "Not every answer mark met") : r.all_pass ? "Every pass mark met" : "Not every pass mark met" }))))));
  return root;
}

// ---------------------------------------------------------------- Staff inbox (demo)
const REASONS = { asked: "Asked for a person", repeated_not_found: "Two questions in a row not found in the documents", listed_topic: "A topic that needs a person" };
const WHY = {
  asked: "The visitor asked for a person.",
  repeated_not_found: "Two questions in a row were not found in the documents, so the assistant offered a person and the visitor accepted.",
  listed_topic: "The question is about a topic that always goes to a person, such as damage or a complaint.",
};
/** A date in the viewer's own zone, as YYYY-MM-DD (the banner names the day, not the second). */
function dateOnly(iso) {
  if (/^\d{4}-\d\d-\d\d$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : new Intl.DateTimeFormat("sv-SE", { dateStyle: "short" }).format(d);
}
function formatTime(iso) {
  try { return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)); } catch { return iso; }
}
function pageName(ref) {
  const m = /^d(\d+):p(\d+)$/.exec(ref);
  return m ? `${docTitle(Number(m[1]))}, page ${m[2]}` : ref;
}
function cardNode(card, isExample) {
  // A list of folded rows, like a help desk's inbox (Intercom's list): the title, who, when and the visitor's first words show; a tap opens the whole conversation. The visitor's own cards start open, the made-up examples start folded.
  const first = card.conversation.find((t) => t.role === "user")?.text ?? "";
  return h("li", { class: "inbox-card", "data-testid": "inbox-card" }, h("details", { open: !isExample },
    h("summary", {},
      h("span", { class: "sum-line" }, h("strong", { text: REASONS[card.reason] ?? card.reason }), isExample ? h("span", { class: "example-label", "data-testid": "example-label", text: "Example" }) : null, h("time", { class: "small muted", datetime: card.time_utc, text: formatTime(card.time_utc) }), icon("right", { width: 16, height: 16, class: "chev" })),
      h("span", { class: "sum-preview small muted", text: first })),
    h("div", { class: "card-body" },
      h("p", { class: "card-why", "data-testid": "card-why" }, h("strong", { text: "Why it was handed off: " }), WHY[card.reason] ?? card.reason),
      h("ul", { class: "convo" }, ...card.conversation.map((t) => h("li", { "data-testid": t.role === "user" ? "card-visitor" : "card-assistant" }, h("span", { class: "who", text: t.role === "user" ? "The visitor asked" : "The assistant replied" }), t.text))),
      h("p", { class: "small muted", "data-testid": "card-pages", text: card.pages_consulted.length ? `Pages consulted: ${card.pages_consulted.map(pageName).join("; ")}` : "Pages consulted: none" }))));
}
async function inboxScreen() {
  const root = h("div", { class: "inbox-screen" }, head("inbox", "Staff inbox (demo)"));
  try {
    await loadManifest().catch(() => null);
    const { res, body } = await getJson(`/api/handoffs?session_id=${encodeURIComponent(sessionId())}`);
    if (!res.ok || !body) throw new Error("inbox");
    root.append(h("p", { class: "small muted", "data-testid": "inbox-privacy", text: "Only this browser can see your hand-offs; they are deleted after 30 days. The labelled examples are made up." }));
    if (!body.own.length && !body.examples.length) root.append(h("p", { class: "notice soft", text: "Nothing here yet. Try “I want to talk to a person” on the Ask screen." }));
    else if (!body.own.length) root.append(h("p", { class: "small muted", "data-testid": "inbox-empty-hint", text: "You have no hand-offs yet. Try “I want to talk to a person” on the Ask screen." }));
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
    h("ol", { class: "flow-diagram", "data-testid": "flow-diagram", "aria-label": "The five stages, in order" },
      ...[["Ask", "your question"], ["Find", "by meaning and keywords"], ["Write", "the model, with quotes"], ["Check", "code looks up each quote", "flow-check"], ["Show", "answer and pages"]].map(([name, sub, id]) =>
        h("li", { class: "flow-stage", "data-testid": "flow-stage" }, h("strong", { text: name }), h("span", { ...(id ? { "data-testid": id } : {}), text: sub })))),
    h("ol", { class: "flow", "aria-label": "The steps from question to answer" },
      step("You ask", "Up to 300 characters. Each question is answered on its own."),
      step("Find", "The question is matched to the document text two ways, by meaning and by keywords. The best passages are re-ranked."),
      step("Write", "A language model writes the answer as structured data, with an exact quote for every claim."),
      step("Check", "Code, not the model, looks for each quote on the page it names. A claim without a verified quote is dropped."),
      step("Show", "You see the answer with its sources, or a plain \"not in the documents\", or an offer of a person.")),
    h("h2", { text: "The three kinds of answer" }),
    h("dl", { class: "glossary" },
      h("dt", { text: "Sources" }), h("dd", { text: "Every answer lists the document, the page and the quoted words, and one tap opens the page with the passage marked." }),
      h("dt", { text: "Not in the documents" }), h("dd", { text: "If no quote can be verified, the demo says so instead of guessing, and offers two next steps." }),
      h("dt", { text: "Talk to a person" }), h("dd", { text: "A direct request, a topic the documents say needs a person (such as a complaint), or two misses in a row hands over to a person. In this demo nothing is sent anywhere." }),
      h("dt", { text: "Staff inbox (demo)" }), h("dd", { text: "Where a hand-off would arrive. It shows only your own hand-offs from this browser, plus three labelled examples." })),
    h("h2", { text: "Built with" }),
    h("p", { "data-testid": "built-with", text: "The live answers come from Gemma 4 on Cloudflare Workers AI, a free model for this demo, picked by test: it kept inside the cost and speed marks on a 40-question set. Search is by meaning (embeddings in Cloudflare's vector store) and by keywords, re-ranked; a Cloudflare Worker with a small database holds hand-offs and logs. The test report names the model behind each run, and a stronger model can be swapped in by changing one setting." }),
    h("h2", { text: "Swapping the parts" }),
    h("p", { text: "The chat model, the embedding model, the re-ranker and the vector store each sit behind one small interface. A deployment changes them by setting names, so a client's own model or key can replace the demo's." }),
    h("h2", { text: "Limits, privacy and cost" }),
    h("ul", {}, h("li", { text: "Each visitor gets a small number of live questions a day (the Ask screen shows how many are left). The saved examples are free." }),
      h("li", { text: "The demo has a daily budget. When it is used up the status line says \"paused\" and the examples still work." }),
      h("li", { text: "Questions and hand-offs are kept for 30 days to improve the demo, then deleted. There is no sign-in, and each visitor sees only their own hand-offs." }),
      h("li", { text: "A daily check asks three fixed questions and posts the result to the \"Daily self-check\" line at the foot of the page (in the menu on a phone)." }),
      h("li", { text: "All the documents, names and numbers are made up. The code is published as a clean public copy at launch." })),
    h("h2", { text: "See the evidence" }),
    h("p", {}, h("a", { href: "/report", text: "The test report" }), " shows the pass marks and every test question. ", h("a", { href: "/case-study", text: "The case study" }), " explains what was built and why."));
}

// ---------------------------------------------------------------- Case study and not found
// The case study is published on the site (agreed with the site session, 2026-12-16); this screen only points there. The address is the banner's own link, so it is written once, in index.html.
function caseStudyScreen() {
  const href = $('[data-testid="sample-banner"] a').href;
  return h("div", { class: "prose" }, head("case-study", "Case study"),
    h("p", { text: "The case study for this sample is on Hariharan Mohan's site: what was built and why, a screenshot of each feature, and the published test results." }),
    h("p", {}, h("a", { class: "btn primary", href, text: "Read the case study" })));
}
function notFoundScreen() {
  return h("div", { class: "prose" }, h("div", { class: "screen-head" }, h("h1", { text: "Page not found" }), h("p", { class: "help", "data-testid": "help", text: "That address is not part of this sample." })), h("a", { class: "btn primary", href: "/", text: "Go to Ask" }));
}

// ---------------------------------------------------------------- start
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.("a[href]");
  if (!a || a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || /^\/(docs|results|api|case-study\.html)(\/|$)/.test(url.pathname)) return;
  if (url.pathname === location.pathname && url.hash) return;
  e.preventDefault();
  if (parseRoute(url.pathname).pv) opener = a;
  navigate(url.pathname + url.search, { from: a.dataset.from ?? null, keepScroll: !!parseRoute(url.pathname).pv, focus: !parseRoute(url.pathname).pv });
});
window.addEventListener("popstate", async () => { await render(); window.scrollTo(0, history.state?.scrollY ?? 0); });

buildNav();
placeFoot();
matchMedia("(max-width: 59.99em)").addEventListener("change", placeFoot);
initTheme();
initMenu();
history.scrollRestoration = "manual";
loadStatus();
render({ focus: false });
