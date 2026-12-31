// The Worker's application: routes, limits, logging (SPEC 3, 9, 10).
// `createApp(deps)` takes its model, embedder, re-ranker and vector store as arguments, so tests run it with fakes
// against the real local D1 (the same shape Agam uses). Every cap is read before any write (SPEC 9, check before write).
import company from "../config/company.json" with { type: "json" };
import prices from "../config/prices.json" with { type: "json" };
import { answerFlow, CallFailed, WANTS_PERSON, type FlowResult } from "./answer-flow.ts";
import { ANSWER_SCHEMA, buildPrompt, PROMPT_VERSION, type Prompt } from "./answer.ts";
import { createPoolMeter } from "./adapters/index.ts";
import { chatNeurons, dayUtc, estimateNeurons, failedCallNeurons, harnessGate, nextReset, poolConfigFromEnv, searchNeurons, visitorKey, type PoolMeter, type Prices } from "./caps.ts";
import { loadedDocuments, tooLarge, putDocument, removeDocument } from "./documents.ts";
import { inTheirLanguage, looksReported, maybeDanger, restsOnDanger, spotDanger, type Danger } from "./danger.ts";
import { BadOutput, Busy, CHAT_TIMEOUT_MS, ModelGone, NoSecondTry, QuotaExceeded, Timeout, withTimeout } from "./errors.ts";
import { createOutlets, HANDOFF_LINES, inboxFor, type CardReason, type HandOffCard, type HandOffOutlet } from "./handoff.ts";
import { PAGE_CACHE, withSecurityHeaders } from "./headers.ts";
import { EXAMPLE_GROUPS, type ExampleGroup } from "./examples.ts";
import { forTheCase, labelled, type DocumentInfo } from "./labels.ts";
import { purgeExpired } from "./retention.ts";
import { findChunks, findMore } from "./retrieval.ts";
import { CHECK_SCHEMA } from "./second-check.ts";
import { served } from "./served.ts";
import type { ChatModel, Embedder, Reranker, VectorStore } from "./ports/model.ts";
import type { Chunk, PageText } from "./types.ts";
import { quoteAppearsOnPage } from "./verify.ts";

export type Deps = {
  chat: ChatModel;
  standbyChat?: ChatModel;
  embedder: Embedder;
  reranker: Reranker;
  store: VectorStore;
  now: () => Date;
  /** How much the other demos used today; defaults to the config's meter (POOL_METER). */
  pool?: PoolMeter;
};
export type AppEnv = { DB: D1Database; ASSETS?: Fetcher; HARNESS_KEY: string; VISITOR_SECRET: string; DEMO_DAILY_NEURON_CAP: string; HARNESS_DAILY_NEURON_CAP: string; VISITOR_DAILY_QUESTIONS: string;
  /** The most typed questions a day from everyone together. For an answer model outside Cloudflare it takes the place of the Neuron cap, which then counts the search alone. */ LIVE_DAILY_QUESTIONS?: string;
  ACCOUNT_POOL_NEURONS: string; POOL_RESERVE_NEURONS: string; DAILY_CHECK_RESERVE_NEURONS: string; OTHER_DEMOS_NEURON_CEILING: string; POOL_METER: string;
  HANDOFF_OUTLETS?: string; HANDOFF_WEBHOOK_URL?: string;
  /** Hand-offs by email: the address of the team, the address they come from, and Cloudflare's email binding (README). */ HANDOFF_EMAIL_TO?: string; HANDOFF_EMAIL_FROM?: string; EMAIL?: { send(message: unknown): Promise<unknown> }; CHAT_MAX_OUTPUT_TOKENS?: string;
  /** The most hand-offs the button may store in one day, from everyone together. */ HANDOFF_DAILY_CAP?: string; CHAT_TIMEOUT_MS?: string; SEARCH_TIMEOUT_MS?: string;
  /** "on" lets `npm run ingest` change the documents of this copy, with the harness key. Off in the live demo. */ LOAD_DOCUMENTS?: string;
  /** The company's own phone numbers, web and email addresses, comma separated. An answer never passes on any other, even one printed in a document. */ COMPANY_CONTACTS?: string;
  /** "on": a second, short model call reads each point beside its quote before it is shown (src/second-check.ts). */ SECOND_CHECK?: string };

const PRICES = prices as unknown as Prices;
/** The longest first prompt these documents can make (the rules, the six longest excerpts with their labels and the longest question come to 18,263 characters, which test/unit/answer.test.ts counts, and the lines that code adds for some questions to a few hundred more), so what is set aside for a question
 * covers its first call. Less than that and questions that arrive together each wait for a little more, and starve each other. */
const FULL_PROMPT_CHARS = 18_700;
/** A visitor's session id is a random id the browser makes. Anything shorter or odder is treated as "no session", never as a shared one. */
const SESSION_ID = /^[A-Za-z0-9_-]{8,80}$/;
/** A visit can make at most this many saved hand-off cards (a guard against filling the table). */
const MAX_CARDS_PER_SESSION = 10;
/** The second check writes one line for each point. */
const CHECK_MAX_TOKENS = 500;
const MAX_CARDS_PER_VISITOR_DAY = 20;
const MAX_CARDS_PER_DAY = 200;
/** A question that cost something and still got no answer is given back this often to one visitor in a day; after that it counts, so nobody can spend the whole day on failures. */
const MAX_FAILED_FREE = 3;
/** The daily check asks three questions; four checks fit in one day. They are counted apart, so neither the visitors nor the check can use up the other's. */
const CHECK_DAILY_QUESTIONS = 12;
/** Set aside for the searches of one question when the answer model costs no Neurons. One search took 1.8 on average (config/running-cost.json), and there are two at most. */
const SEARCHES_NEURONS = 6;
/** The largest request body read. The longest real one is a question of 300 characters and a few ids. */
const MAX_BODY_CHARS = 10_000;
/** How long the backup model answers after the main one failed or was switched off, before the main one is tried again. */
const MAIN_FAILED_MS = 5 * 60_000;
const MAIN_GONE_MS = 60 * 60_000;
// The app's own page routes (client router in public/app.js): the Worker answers these with the app, so a reload or an outside link works (SPEC 3, audit of batch 3).
const PAGE_ROUTE = /^\/(documents(\/\d+\/\d+)?|report(\/[\w.-]+)?|inbox|how-it-works)?\/?$/;
/** The demo's old Case study page (retired 2026-12-22): links that already exist go to the case study on the site. */
const CASE_STUDY_URL = "https://hariharanmohan.com/samples/doc-qa/";
/** A model that is not on Cloudflare (a fake, a local model, a client's own) is priced as the demo's default model so the caps behave the same everywhere. */
const STAND_IN_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MESSAGES = {
  // The page shows the same sentence with the time in the visitor's own zone, from `back_at` (review finding 10).
  paused: "Today's live questions are used up. They are back at 00:00 UTC. The examples still work.",
  // The money at a paid model is used up. No day is promised here: the page adds it when the supplier has named one.
  money: "Live questions are paused for now. The examples still work.",
  // The words agreed for sample 6 (Hari, 2026-12-27), fitted to this demo.
  elsewhere: "No live questions where you are. Claude, the AI model that answers, is offered only in certain countries. The examples still work.",
  refused: "I can't answer that question. Ask another one, or try an example.",
  limit: "You have asked your live questions for today. They are back at 00:00 UTC. The examples still work.",
  busy: "Many people are asking right now. Try again in a moment.",
  error: "Something went wrong on our side. Try again, or try an example.",
  notInDocuments: "I couldn't find this in the documents.",
  unchecked: "I found pages about this, but I couldn't check my answer against them.",
};

/** An outlet that hangs must not hold the visitor's answer back. */
const DANGER_CARD_TIMEOUT_MS = 3_000;
const OUTLET_TIMEOUT_MS = 8_000;

// One question at a time per visitor. Held in this isolate's memory: enough for one visitor's own double tap (SPEC 9).
const inFlight = new Set<string>();

/** A setting that must be a number, or the request fails closed (never "no limit" because a variable is missing). */
function needNumber(env: AppEnv, name: keyof AppEnv): number {
  const v = Number(env[name]);
  if (env[name] === undefined || env[name] === "" || !Number.isFinite(v) || v < 0) throw new Error(`${String(name)} is missing or not a number (it is config, SPEC 9)`);
  return v;
}
function optionalNumber(env: AppEnv, name: keyof AppEnv, fallback: number): number {
  return env[name] === undefined || env[name] === "" ? fallback : needNumber(env, name);
}
async function readJson<T>(req: Request): Promise<T | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_CHARS) return null;
  try { const t = await req.text(); const v: unknown = t.length > MAX_BODY_CHARS ? null : JSON.parse(t); return v !== null && typeof v === "object" ? (v as T) : null; } catch { return null; }
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const authorised = (req: Request, env: AppEnv): boolean => {
  const given = req.headers.get("authorization") ?? "";
  const want = `Bearer ${env.HARNESS_KEY}`;
  if (!env.HARNESS_KEY || given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= given.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
};

/** A visitor's question or hand-off comes from the demo's own page. A browser always names the page's address on a POST, so another website cannot send one in a visitor's name (review finding 4). */
const fromOwnPage = (req: Request): boolean => { try { return new URL(req.headers.get("origin") ?? "").host === new URL(req.url).host; } catch { return false; } };
const visitorOf = (req: Request, day: string, env: AppEnv): Promise<string> => visitorKey(req.headers.get("cf-connecting-ip") ?? "0.0.0.0", day, env.VISITOR_SECRET);

function priceModel(chatId: string): string {
  const [provider, ...rest] = chatId.split(":");
  const model = rest.join(":");
  if (PRICES.chat[model]) return model;
  if (provider === "workers-ai") throw new Error(`no price for ${model} in config/prices.json`); // a misconfiguration, never a guess
  return STAND_IN_MODEL;
}

/** How many questions a day everyone together may ask, or null when only Neurons are counted. */
const liveCap = (env: AppEnv): number | null => (env.LIVE_DAILY_QUESTIONS === undefined || env.LIVE_DAILY_QUESTIONS === "" ? null : needNumber(env, "LIVE_DAILY_QUESTIONS"));
/** This model's answers cost no Neurons: it runs outside Cloudflare, and the daily number of questions is its limit. Without that number it is priced like the stand-in, so a cap always holds. */
const outside = (env: AppEnv, chatId: string): boolean => liveCap(env) !== null && !chatId.startsWith("workers-ai:");
/** What is set aside for one question before anything is spent. */
const firstNeurons = (env: AppEnv, chatId: string): number => (outside(env, chatId) ? SEARCHES_NEURONS : estimateNeurons(priceModel(chatId), FULL_PROMPT_CHARS, optionalNumber(env, "CHAT_MAX_OUTPUT_TOKENS", 700), PRICES));
/** Claude may be used only where it is offered. The owner's own runs and other models have no such rule. */
const elsewhere = (req: Request, chat: ChatModel): boolean => chat.id.startsWith("anthropic:") && !served((req as { cf?: { country?: unknown; regionCode?: unknown } }).cf);
/** Everyone's questions of one kind today, in the same table as a visitor's own. */
const everyone = (kind: string) => `all:${kind}`;
/** Money used up at the supplier: until when nobody is asked, and the day the supplier named, if it did. */
type MoneyOut = { until: string; back_at: string | null };
const moneyOut = (st: Map<string, string>, now: Date): MoneyOut | null => { const m = JSON.parse(st.get("money_out") ?? "null") as MoneyOut | null; return m && m.until > now.toISOString() ? m : null; };

async function state(db: D1Database, keys: string[]): Promise<Map<string, string>> {
  const rows = await db.prepare(`SELECT key, value FROM service_state WHERE key IN (${keys.map(() => "?").join(",")})`).bind(...keys).all<{ key: string; value: string }>();
  return new Map(rows.results.map((r) => [r.key, r.value]));
}
const setState = (db: D1Database, key: string, value: string, now: Date) =>
  db.prepare("INSERT INTO service_state (key, value, updated_utc) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_utc = excluded.updated_utc").bind(key, value, now.toISOString());

/** Adds one to a day's counter for a key, only while it is under its cap: one atomic statement, so requests at the same moment cannot all pass. `changes` is 0 when it was full. */
const take = (db: D1Database, day: string, key: string, cap: number) =>
  db.prepare("INSERT INTO visitor_days (day_utc, visitor_hash, questions) SELECT ?1, ?2, 1 WHERE ?3 >= 1 ON CONFLICT(day_utc, visitor_hash) DO UPDATE SET questions = questions + 1 WHERE questions < ?3").bind(day, key, cap);
/** Sets Neurons aside in a day's bucket, only while the total stays within the cap (atomic, as above). */
const setAside = (db: D1Database, day: string, bucket: string, neurons: number, cap: number) =>
  db.prepare("INSERT INTO daily_counters (day_utc, bucket, neurons, questions) SELECT ?1, ?2, ?3, 0 WHERE ?3 <= ?4 ON CONFLICT(day_utc, bucket) DO UPDATE SET neurons = neurons + ?3 WHERE neurons + ?3 <= ?4").bind(day, bucket, neurons, cap);
/**
 * What is set aside and not yet spent, beside the total: a rush fills the day with set-aside amounts long before it is used up (retest row 35).
 * One row for each minute in which questions began, so an amount whose question died before it was settled is known by its age and given back.
 */
const HELD = "held:";
const HOLD_LASTS_MS = 10 * 60_000;
const heldAt = (at: Date) => `${HELD}${at.toISOString().slice(11, 16)}`;
/** The first minute of the day whose set-aside amounts can still belong to a question that is running. */
const oldestHold = (now: Date): string => { const from = new Date(now.getTime() - HOLD_LASTS_MS); return dayUtc(from) === dayUtc(now) ? heldAt(from) : HELD; };
const holding = (db: D1Database, day: string, bucket: string, neurons: number) =>
  db.prepare("INSERT INTO daily_counters (day_utc, bucket, neurons, questions) VALUES (?1, ?2, MAX(0, ?3), 0) ON CONFLICT(day_utc, bucket) DO UPDATE SET neurons = MAX(0, neurons + ?3)").bind(day, bucket, neurons);
const took = (r: D1Result | undefined): boolean => (r?.meta.changes ?? 0) > 0;
/** The day's limit leaves no room for this call. */
class Refused extends Error { override name = "Refused"; reason: string; constructor(reason: string) { super(`refused: ${reason}`); this.reason = reason; } }

type Last = { request_id: string; conversation: HandOffCard["conversation"]; pages: string[] };
type NewCard = Omit<HandOffCard, "id">;
/** The same visit, day, reason and words give the same number, so a second tap finds the card that is there. */
async function cardId(c: NewCard): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([c.session_id, c.time_utc.slice(0, 10), c.reason, c.conversation])));
  return [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
type Miss = { count: number; conversation: HandOffCard["conversation"]; pages: string[] };
/** The three pages the search put first, for an answer that found nothing (review finding 1). */
const nearestPages = (chunks: Chunk[]) => [...new Map(chunks.map((c) => [`${c.doc_id}:${c.page}`, { doc_id: c.doc_id, page: c.page }])).values()].slice(0, 3);
/** The company's own words for danger, with the page they stand on (config/company.json), and the same first step in the visitor's language when the app has it. */
const safetyLine = (kind: Danger, question: string) => { const also = inTheirLanguage(question); return { ...company.safety[kind], ...(also ? { also } : {}) }; };
/** What lets work go on after the reply is sent (the Worker's own `ctx`). */
type Later = { waitUntil(work: Promise<unknown>): void };
const pageRef = (c: { doc_id: number; page: number }) => `d${String(c.doc_id).padStart(2, "0")}:p${c.page}`;

export function createApp(deps: Deps): { fetch(req: Request, env: AppEnv, ctx?: Later): Promise<Response> } {
  // The 30-day clean-up is `POST /api/admin/purge`, which the GitHub daily check calls on the live demo (no cron there: SPEC 10.1, revised 2026-12-13). A copy of the app can use the daily timer in src/index.ts instead.

  const allChunks = async (db: D1Database): Promise<Chunk[]> => (await db.prepare("SELECT id, doc_id, page, heading, text FROM chunks").all<Chunk>()).results;
  // The list of documents the page serves: their titles, whom each one's rules are for, and the days they cover. A new list comes with a new deploy, so one read is enough.
  let list: DocumentInfo[] | undefined;
  async function documents(env: AppEnv): Promise<DocumentInfo[]> {
    if (list || !env.ASSETS) return list ?? [];
    try { const res = await env.ASSETS.fetch("https://assets.local/docs/manifest.json"); if (res.ok) return (list = (await res.json()) as DocumentInfo[]); } catch (e) { console.error("the list of documents could not be read; answering without it", e); }
    return [];
  }
  /** Every passage with its document's name and case, without the versions whose dates do not fit this question. */
  const passages = async (env: AppEnv, question: string): Promise<Chunk[]> => { const [all, docs] = await Promise.all([allChunks(env.DB), documents(env)]); return forTheCase(question, labelled(all, docs), docs, deps.now()); };
  type OnSearch = Parameters<typeof findChunks>[2]["onSearch"];
  const finder = (env: AppEnv, onSearch?: OnSearch, withoutAllowance = false) => ({ embedder: deps.embedder, store: deps.store, reranker: deps.reranker, searchTimeoutMs: optionalNumber(env, "SEARCH_TIMEOUT_MS", 4_000), onSearch, withoutAllowance });
  /** Cloudflare's allowance is out for today and the answers need it too. Claude's do not: the search then goes on by words (2026-12-31). */
  const allowanceOut = (env: AppEnv, st: Map<string, string>, day: string): boolean => st.get("paused_day") === day && !outside(env, deps.chat.id);

  async function pagesFor(db: D1Database, chunks: Chunk[]): Promise<PageText[]> {
    const wanted = [...new Map(chunks.map((c) => [`${c.doc_id}:${c.page}`, c])).values()];
    if (wanted.length === 0) return [];
    const where = wanted.map(() => "(doc_id = ? AND page = ?)").join(" OR ");
    return (await db.prepare(`SELECT doc_id, page, text FROM pages WHERE ${where}`).bind(...wanted.flatMap((c) => [c.doc_id, c.page])).all<PageText>()).results;
  }

  /** The answer path: checks first (reads only), then find, then the model call, then one batch of writes (SPEC 3.1, 3.4, 9). */
  async function ask(req: Request, env: AppEnv, ctx?: Later): Promise<Response> {
    const harness = authorised(req, env);
    const body = await readJson<{ question?: unknown; session_id?: unknown; live?: unknown; daily_check?: unknown }>(req);
    if (!body) return json({ message: "The request is not valid JSON." }, 400);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (question.length === 0 || question.length > 300) return json({ message: "Ask a question of 1 to 300 characters." }, 400);
    if (!harness && body.live === false) return json({ message: "Saved answers come from /api/examples." }, 400);
    // Only a visitor's own random session id keeps misses and hand-offs. No id (or a malformed one), and every harness call, keeps none:
    // a shared fallback id would let strangers read each other's questions (SPEC 3.3, 10.4).
    const session = !harness && typeof body.session_id === "string" && SESSION_ID.test(body.session_id) ? body.session_id : null;
    const now = deps.now();
    const day = dayUtc(now);
    const kind: "demo" | "harness" | "check" = harness ? (body.daily_check === true ? "check" : "harness") : "demo";
    const db = env.DB;
    const started = Date.now();
    // Danger comes before every setting, every limit and every model: it costs no question and no Neurons, and it works when both are gone (finding 24).
    const danger = spotDanger(question);
    if (danger) return dangerReply(req, env, ctx, { question, kind, session, danger, now, started });
    // Any other danger word: the safety line comes first and the answer below it. The model can add a danger, never take the line away; when no model can be asked, the line comes instead of "used up" or an error.
    const maybe = kind === "demo" ? maybeDanger(question) : null;
    if (!maybe) return answer();
    const res = await answer().catch((e) => { console.error(e); return null; });
    if (res && ![403, 429, 502, 503].includes(res.status)) return res;
    // Told as something that is happening, in any language: treated as danger. Only a danger word in a question ("what does a burnt cable cost"): the line, and why there is no answer; nobody is called out for it.
    if (looksReported(question)) return dangerReply(req, env, ctx, { question, kind, session, danger: maybe, now, started });
    return json({ ...(res ? ((await res.json()) as object) : { message: MESSAGES.error }), safety: safetyLine(maybe, question) }, res?.status ?? 502);

    async function answer(): Promise<Response> {
    if (!harness && elsewhere(req, deps.chat)) return json({ message: MESSAGES.elsewhere, elsewhere: true }, 403);
    const perVisitor = needNumber(env, "VISITOR_DAILY_QUESTIONS");
    const cfg = poolConfigFromEnv(env);
    const maxOut = optionalNumber(env, "CHAT_MAX_OUTPUT_TOKENS", 700);

    let vkey = "";
    if (!harness) {
      vkey = await visitorOf(req, day, env);
      if (inFlight.has(vkey)) return json({ message: "One question at a time. Wait for the answer, then ask again." }, 409);
      inFlight.add(vkey); // checked and taken with no await in between, so two quick taps cannot both pass
    }
    try {
      // 1. Reads only: the visitor's allowance, today's counters, the service state. Over a limit: turned away, nothing written, no model Neurons spent.
      const allCap = liveCap(env) === null ? null : kind === "check" ? CHECK_DAILY_QUESTIONS : liveCap(env)!, allKey = everyone(kind);
      const counts = (await db.prepare("SELECT visitor_hash, questions FROM visitor_days WHERE day_utc = ? AND visitor_hash IN (?, ?)").bind(day, vkey, allKey).all<{ visitor_hash: string; questions: number }>()).results;
      const countOf = (key: string) => counts.find((r) => r.visitor_hash === key)?.questions ?? 0;
      const visitorQuestions = harness ? 0 : countOf(vkey);
      const limitBody = () => json({ message: MESSAGES.limit, live_left: 0, back_at: nextReset(now) }, 429);
      if (!harness && visitorQuestions >= perVisitor) return limitBody();
      const counters = async () => (await db.prepare("SELECT bucket, neurons FROM daily_counters WHERE day_utc = ?").bind(day).all<{ bucket: string; neurons: number }>()).results;
      let rows = await counters();
      const oldest = oldestHold(now), hold = heldAt(now);
      if (rows.some((r) => r.bucket.startsWith(HELD) && r.bucket < oldest && r.neurons > 0)) {
        const stale = "day_utc = ?1 AND bucket LIKE 'held:%' AND bucket < ?2";
        await db.batch([db.prepare(`UPDATE daily_counters SET neurons = MAX(0, neurons - (SELECT COALESCE(SUM(neurons), 0) FROM daily_counters WHERE ${stale})) WHERE day_utc = ?1 AND bucket = 'demo'`).bind(day, oldest), db.prepare(`UPDATE daily_counters SET neurons = 0 WHERE ${stale}`).bind(day, oldest)]);
        rows = await counters();
      }
      const used = (b: string) => rows.find((r) => r.bucket === b)?.neurons ?? 0;
      const st = await state(db, ["standby_since", "main_down_until", "paused_day", "money_out", ...(session ? [`miss:${session}`] : [])]);
      const pausedBody = (reason: string) => json({ message: MESSAGES.paused, paused: true, reason, back_at: nextReset(now) }, 503);
      const moneyBody = (backAt: string | null) => json({ message: MESSAGES.money, paused: true, reason: "money", back_at: backAt }, 503);
      // The daily check goes on asking, so the demo wakes by itself when there is money again before that day.
      const broke = kind === "check" ? null : moneyOut(st, now);
      if (broke) return moneyBody(broke.back_at);
      if (allCap !== null && countOf(allKey) >= allCap) return pausedBody("all_used");
      if (allowanceOut(env, st, day)) return pausedBody("account_quota"); // the account's allowance is out: no call, no write
      const own = rows.reduce((s, r) => s + (r.bucket.startsWith(HELD) ? 0 : r.neurons), 0);
      const busyBody = () => json({ message: MESSAGES.busy, busy: true }, 503);
      /** The demo's total is full: used up, or only waiting for the questions that are being answered now? */
      const fullBody = async (needed: number) => {
        const latest = await counters(), n = (b: string) => latest.reduce((s, r) => s + (r.bucket.startsWith(b) ? r.neurons : 0), 0);
        return kind === "demo" && n(HELD) > 0 && n("demo") - n(HELD) + needed <= cfg.demoCeiling ? busyBody() : pausedBody(kind === "demo" ? "demo_cap" : kind === "check" ? "check_reserve" : "harness_ceiling");
      };
      let others = 0;
      if (kind !== "demo") {
        try { others = await (deps.pool ?? createPoolMeter(env as unknown as Record<string, unknown>)).othersUsedToday(day, own); } catch { return pausedBody("pool_unknown"); } // the meter fails closed
      }
      // The backup model answers for a while after the main one failed, so a slow spell does not make every visitor wait for the same failure (finding 20). A scoring run always asks for the main one.
      const resting = kind !== "harness" && deps.standbyChat !== undefined && (st.get("main_down_until") ?? "") > now.toISOString();
      let chat = resting ? deps.standbyChat! : deps.chat;
      /** The gate for one more call, given what this request has already been charged. Null means go ahead. */
      const refuse = (estimate: number, charged: number): string | null => {
        if (kind === "demo") return used("demo") + charged + estimate > cfg.demoCeiling ? "demo_cap" : null;
        const g = harnessGate(kind === "check" ? "daily_check" : "run", estimate, cfg, { ownUsedToday: own + charged, harnessUsedToday: used("harness") + (kind === "harness" ? charged : 0), checkUsedToday: used("check") + (kind === "check" ? charged : 0), othersUsedToday: others });
        return g.ok ? null : g.reason;
      };
      const full = firstNeurons(env, chat.id);
      const early = refuse(full, 0);
      if (early) return early === "demo_cap" ? fullBody(full) : pausedBody(early);

      // 2. Set aside the most a first answer can cost and take one of the visitor's questions, before anything is spent. The reads above can be out of date when many
      // questions come at once; these two statements cannot. If the write fails, nothing is asked (finding 4). What was not spent is given back in step 4.
      const bucketCap = kind === "demo" ? cfg.demoCeiling : kind === "check" ? cfg.checkReserve : cfg.harnessCeiling - cfg.checkReserve;
      let held = 0, charged = 0, paidFor = false;
      const giveBack = (neurons: number) => db.prepare("UPDATE daily_counters SET neurons = MAX(0, neurons - ?) WHERE day_utc = ? AND bucket = ?").bind(neurons, day, kind);
      const returnQuestion = (key = vkey) => db.prepare("UPDATE visitor_days SET questions = questions - 1 WHERE day_utc = ? AND visitor_hash = ? AND questions > 0").bind(day, key);
      const keys: [string, number][] = [...(harness ? [] : [[vkey, perVisitor] as [string, number]]), ...(allCap === null ? [] : [[allKey, allCap] as [string, number]])];
      const [aside, ...slots] = await db.batch([setAside(db, day, kind, full, bucketCap), ...keys.map(([key, cap]) => take(db, day, key, cap)), ...(harness ? [] : [holding(db, day, hold, full)])]);
      const short = keys.find((_, i) => !took(slots[i]));
      if (!took(aside) || short) {
        const undo = [...(took(aside) ? [giveBack(full)] : []), ...keys.filter((_, i) => took(slots[i])).map(([key]) => returnQuestion(key)), ...(harness ? [] : [holding(db, day, hold, -full)])];
        if (undo.length > 0) await db.batch(undo);
        return !took(aside) ? fullBody(full) : short![0] === allKey ? pausedBody("all_used") : limitBody();
      }
      held = full;

      // 3. Find (embedding, keyword list, fusion, re-ranking), then the answer flow. Every model call is gated first and charged after (SPEC 9).
      const usage = { inputTokens: 0, outputTokens: 0 };
      let model = chat.id, quota: QuotaExceeded | null = null, busy = false, refusedByModel = false, standbyAnswered = false, mainFailed: "gone" | "failed" | null = null;
      // A scoring run stops instead: a weaker search must never be scored as the real one.
      let byWords = false;
      const find = finder(env, (use) => { byWords ||= use.failed.length > 0; charged += searchNeurons({ embedder: deps.embedder.id, reranker: deps.reranker.id, ...use }, PRICES); }, kind !== "harness" && outside(env, deps.chat.id));
      // All model calls of one question together get twice the time of one, from the first call on (row 57: 52 seconds and no answer). A call that starts late gets what is left.
      const perCall = optionalNumber(env, "CHAT_TIMEOUT_MS", CHAT_TIMEOUT_MS);
      let until = 0;
      const call = async ({ system, user }: Prompt, maxTokens = maxOut, schema = ANSWER_SCHEMA, writes = true): Promise<{ text: string }> => {
        for (;;) {
          until ||= Date.now() + 2 * perCall;
          const left = Math.min(perCall, until - Date.now());
          if (left < perCall / 5) throw new CallFailed("no time is left for one more call", true); // too short to be worth its cost
          const away = outside(env, chat.id), estimate = away ? 0 : estimateNeurons(priceModel(chat.id), system.length + user.length, maxTokens, PRICES);
          const blocked = refuse(estimate, charged);
          if (blocked) throw new Refused(blocked);
          const more = charged + estimate - held;
          if (more > 0) {
            if (!took(await setAside(db, day, kind, more, bucketCap).run())) throw new Refused(kind === "demo" ? "demo_cap" : "harness_ceiling");
            held += more;
            if (!harness) await holding(db, day, hold, more).run();
          }
          const stop = new AbortController();
          try {
            const reply = await withTimeout(chat.chat({ system, messages: [{ role: "user", content: user }], maxOutputTokens: maxTokens, temperature: 0, jsonSchema: schema, signal: stop.signal }), left, chat.id).finally(() => stop.abort());
            paidFor = true;
            charged += away ? 0 : chatNeurons(priceModel(chat.id), reply.usage, PRICES);
            usage.inputTokens += reply.usage.inputTokens; usage.outputTokens += reply.usage.outputTokens;
            if (writes) model = chat.id; // the one that wrote the answer, not the one that checked it
            standbyAnswered = chat === deps.standbyChat;
            return reply;
          } catch (e) {
            charged += away ? 0 : failedCallNeurons(e, priceModel(chat.id), system.length + user.length, maxTokens, PRICES);
            paidFor ||= e instanceof Timeout || e instanceof BadOutput || !!(e as { usage?: unknown } | null)?.usage;
            const spare = deps.standbyChat && chat !== deps.standbyChat && kind !== "harness";
            if (e instanceof QuotaExceeded && !(e.paid && spare)) { quota = e; throw e; }
            if (e instanceof BadOutput) throw e; // an empty reply: the flow tries once more
            busy = e instanceof Busy; refusedByModel = e instanceof NoSecondTry && !!e.refused;
            const gone = e instanceof ModelGone, final = gone || e instanceof NoSecondTry || e instanceof QuotaExceeded;
            // The main model is switched off, or it failed or was too slow: the next try goes to the backup. A scoring run changes model only when its own is gone.
            if (deps.standbyChat && chat !== deps.standbyChat && (gone || kind !== "harness")) { mainFailed = gone ? "gone" : "failed"; chat = deps.standbyChat; if (final) continue; }
            throw final ? e : new CallFailed(e instanceof Error ? e.message : String(e), e instanceof Timeout);
          }
        }
      };
      let result: FlowResult | null = null, refusedFor: string | null = null;
      try {
        const all = await passages(env, question);
        result = await answerFlow(question, await findChunks(question, all, find), { call: (p) => call(p), ...(env.SECOND_CHECK === "on" ? { check: (p: Prompt) => call(p, CHECK_MAX_TOKENS, CHECK_SCHEMA, false) } : {}), today: now, more: (phrase, have) => findMore(phrase, have, all, find), pages: (c) => pagesFor(db, c), contacts: [...company.contacts, ...(env.COMPANY_CONTACTS ?? "").split(",").map((x) => x.trim()).filter(Boolean)] });
      } catch (e) {
        if (e instanceof QuotaExceeded) { quota = e; refusedFor = "account_quota"; }
        else if (e instanceof Refused) refusedFor = e.reason;
        else console.error("the question got no answer", e);
      }

      // 4. Write once: settle the counter to what was spent, the log, the state. A question that cost nothing and got no answer goes back to the visitor.
      const writes: D1PreparedStatement[] = [db.prepare("UPDATE daily_counters SET neurons = MAX(0, neurons + ?), questions = questions + ? WHERE day_utc = ? AND bucket = ?").bind(charged - held, result ? 1 : 0, day, kind), ...(harness ? [] : [holding(db, day, hold, -held)])];
      // No answer, no question used: a model that never replied is our fault, not the visitor's (retest row 44). The day's total still counts what it may have cost.
      // Everyone's number is a limit on money, so a question the model was paid for stays counted there.
      if (allCap !== null && !result && !paidFor) writes.push(returnQuestion(allKey));
      if (!harness && !result && (refusedFor !== null || !paidFor || took(await take(db, day, `failed:${vkey}`, MAX_FAILED_FREE).run()))) writes.push(returnQuestion());
      const broken: MoneyOut | null = quota?.paid ? { until: quota.backAt ?? nextReset(now), back_at: quota.backAt ?? null } : null;
      if (broken) writes.push(setState(db, "money_out", JSON.stringify(broken), now));
      else if (quota && !outside(env, deps.chat.id)) writes.push(setState(db, "paused_day", day, now));
      else if (result && !standbyAnswered && st.has("money_out")) writes.push(db.prepare("DELETE FROM service_state WHERE key = 'money_out'"));
      if (standbyAnswered && !st.has("standby_since")) writes.push(setState(db, "standby_since", day, now));
      if (standbyAnswered && mainFailed) writes.push(setState(db, "main_down_until", new Date(now.getTime() + (mainFailed === "gone" ? MAIN_GONE_MS : MAIN_FAILED_MS)).toISOString(), now));
      if (result && !standbyAnswered && st.has("standby_since")) writes.push(db.prepare("DELETE FROM service_state WHERE key IN ('standby_since', 'main_down_until')"));
      if (!result) {
        await db.batch(writes);
        if (broken) return moneyBody(broken.back_at);
        if (busy && !refusedFor) return busyBody();
        if (refusedByModel && !refusedFor) return json({ message: MESSAGES.refused, refused: true }, 502);
        return refusedFor ? (refusedFor === "demo_cap" ? fullBody(full) : pausedBody(refusedFor)) : json({ message: MESSAGES.error }, 502);
      }

      const { answer: verified, chunks, second: secondSearch, retry } = result;
      const requestId = crypto.randomUUID();
      const sources = [...new Map(verified.parts.flatMap((p) => p.citations).map((c) => [`${c.doc_id}:${c.page}`, { doc_id: c.doc_id, page: c.page }])).values()];
      const latency = Date.now() - started;
      writes.push(db.prepare("INSERT INTO answer_log (request_id, time_utc, caller, question, status, sources, retrieved_chunk_ids, input_tokens, output_tokens, neurons, model, latency_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(requestId, now.toISOString(), kind === "demo" ? "visitor" : kind, question, verified.status, JSON.stringify(sources), JSON.stringify(chunks.map((c) => c.id)), usage.inputTokens, usage.outputTokens, charged, model, latency));

      // Two misses in a row offer a person (3.2): the session's counter is kept in service_state, for visitors only.
      const missKey = `miss:${session}`;
      const miss: Miss | null = session && st.has(missKey) ? JSON.parse(st.get(missKey)!) : null;
      let message: string | undefined;
      let card: NewCard | null = null, safety: ReturnType<typeof safetyLine> | null = null;
      if (verified.status === "not_in_documents" || verified.status === "unchecked") {
        message = verified.status === "unchecked" ? MESSAGES.unchecked : MESSAGES.notInDocuments;
        if (session) {
          const next: Miss = { count: (miss?.count ?? 0) + 1, conversation: [...(miss?.conversation ?? []), { role: "user", text: question }, { role: "assistant", text: message }], pages: [...new Set([...(miss?.pages ?? []), ...chunks.map(pageRef)])] };
          writes.push(setState(db, missKey, JSON.stringify(next), now));
        }
      } else if (miss) writes.push(db.prepare("DELETE FROM service_state WHERE key = ?").bind(missKey));
      if (verified.status === "handoff") {
        const reason: CardReason = verified.reason === "flood" ? "danger" : verified.reason && verified.reason !== "other" ? verified.reason : WANTS_PERSON.test(question) ? "asked" : "listed_topic";
        message = HANDOFF_LINES[reason];
        if (reason === "danger") safety = safetyLine(verified.reason === "flood" ? "flood" : "danger", question);
        card = { session_id: session ?? "", time_utc: now.toISOString(), reason, conversation: [{ role: "user", text: question }, { role: "assistant", text: safety ? `${safety.text} ${message}` : message }], pages_consulted: [...new Set([...(safety ? [pageRef(safety)] : []), ...chunks.map(pageRef)])] };
      }
      // The last exchange of this browser session, one row each, so "Talk to a person" can send the answer with the question (finding 13). Deleted with the rest after 30 days.
      if (session && !card) writes.push(setState(db, `last:${session}`, JSON.stringify({ request_id: requestId, conversation: [{ role: "user", text: question }, { role: "assistant", text: message ?? verified.parts.map((p) => p.text).join("\n") }], pages: sources.map(pageRef) } satisfies Last), now));
      await db.batch(writes);
      // A card is kept and delivered only for a visitor's own session. A harness run or the daily check must never page a real helpdesk.
      const passed = card && session ? (await deliver(env, db, card, ctx)) !== null : false;
      if (card && session && !passed && !safety) return json({ message: MESSAGES.error }, 502); // nothing may say "passed on" when it was not

      return json({
        request_id: requestId, status: verified.status, parts: verified.parts, message: (safety || (card && !session && !harness)) && !passed ? undefined : message, model,
        usage, neurons: charged, latency_ms: latency, dropped: verified.dropped,
        ...(verified.partial ? { partial: true } : {}), ...(verified.short ? { short: true } : {}),
        ...(verified.status === "not_in_documents" || verified.status === "unchecked" ? { nearest: nearestPages(chunks) } : {}),
        ...(card ? { reason: card.reason } : {}),
        ...(safety ? { safety } : maybe ? { safety: safetyLine(maybe, question) } : restsOnDanger(verified.parts) ? { safety: safetyLine("danger", question) } : {}), ...(safety || (card && !harness) ? { handed_off: passed } : {}),
        ...(harness ? { retrieved: chunks.map((c) => ({ chunk_id: c.id, doc_id: c.doc_id, page: c.page })), ...(secondSearch ? { second_search: secondSearch } : {}), ...(retry ? { retry } : {}), ...(byWords ? { by_words: true } : {}) } : { live_left: Math.max(0, perVisitor - visitorQuestions - 1) }),
      });
    } finally {
      if (vkey) inFlight.delete(vkey);
    }
    }
  }

  /** Danger, spotted by plain code: the company's safety line, then an urgent card. The line must reach the visitor whatever else is broken, so nothing after it can fail the reply. */
  async function dangerReply(req: Request, env: AppEnv, ctx: Later | undefined, q: { question: string; kind: string; session: string | null; danger: Danger; now: Date; started: number }): Promise<Response> {
    const safety = safetyLine(q.danger, q.question), requestId = crypto.randomUUID(), at = q.now.toISOString();
    let handedOff = false;
    // The visitor waits three seconds at most for the card to be stored: the line matters more.
    try { await withTimeout((async () => {
      const db = env.DB;
      // Past the day's card limits nothing is stored, the log included, so this path cannot be used to fill the table.
      const card: NewCard | null = q.session ? { session_id: q.session, time_utc: at, reason: "danger", conversation: [{ role: "user", text: q.question }, { role: "assistant", text: `${safety.text} ${HANDOFF_LINES.danger}` }], pages_consulted: [pageRef(safety)] } : null;
      // The same report again: the team has it already, so it is passed on, and it takes nothing from the limit.
      if (card && await cardKept(db, await cardId(card))) { handedOff = true; return; }
      const allowed = q.kind !== "demo" || await cardAllowed(req, env, q.session ?? "no-session", q.now, "cards-urgent");
      if (allowed) {
        await db.prepare("INSERT INTO answer_log (request_id, time_utc, caller, question, status, sources, retrieved_chunk_ids, input_tokens, output_tokens, neurons, model, latency_ms) VALUES (?,?,?,?,'handoff',?,'[]',0,0,0,'none',?)")
          .bind(requestId, at, q.kind === "demo" ? "visitor" : q.kind, q.question, JSON.stringify([{ doc_id: safety.doc_id, page: safety.page }]), Date.now() - q.started).run();
        if (card) handedOff = (await deliver(env, db, card, ctx)) !== null;
      }
    })(), DANGER_CARD_TIMEOUT_MS, "storing the danger card"); } catch (e) { console.error("the danger card was not stored", e); }
    return json({ request_id: requestId, status: "handoff", reason: "danger", safety, handed_off: handedOff, parts: [], message: handedOff ? HANDOFF_LINES.danger : undefined, model: "none", usage: { inputTokens: 0, outputTokens: 0 }, neurons: 0, latency_ms: Date.now() - q.started, dropped: 0, ...(q.kind === "demo" ? {} : { retrieved: [] }) });
  }

  /** May this visitor leave one more card? Three counters, each one atomic statement: per session, per visitor and for everyone together, per day (finding 4). Urgent cards and the saved examples have totals of their own, so neither can be crowded out by the other (retest row 42). An urgent card also has its own two smaller counters: ten ordinary hand-offs must not use up a visitor's danger report. */
  async function cardAllowed(req: Request, env: AppEnv, session: string, now: Date, total: "cards-all" | "cards-urgent" | "cards-example" = "cards-all"): Promise<boolean> {
    const day = dayUtc(now);
    const own = total === "cards-urgent" ? total : "cards";
    for (const [key, cap] of [[`${own}-s:${session}`, MAX_CARDS_PER_SESSION], [`${own}-v:${await visitorOf(req, day, env)}`, MAX_CARDS_PER_VISITOR_DAY], [total, optionalNumber(env, "HANDOFF_DAILY_CAP", MAX_CARDS_PER_DAY)]] as const) {
      if (!took(await take(env.DB, day, key, cap).run())) return false;
    }
    return true;
  }

  /**
   * Hands a card to every outlet that is switched on, and says whether the inbox has it: that is what "passed on" rests on. The email and the webhook go out after the reply,
   * so a slow one never holds back a safety line; one that fails is logged, and the card is still in the inbox.
   */
  async function deliver(env: AppEnv, db: D1Database, fields: NewCard, ctx?: Later): Promise<HandOffCard | null> {
    const card: HandOffCard = { id: await cardId(fields), ...fields };
    if (await cardKept(db, card.id)) return card; // the same hand-off sent twice is one card, and the team hears of it once
    let again = false; // two taps at the same moment: the second finds the first one's card
    const send = async (o: HandOffOutlet) => { try { await withTimeout(o.deliver(card), OUTLET_TIMEOUT_MS, o.name); return true; } catch (e) { console.error(`hand-off outlet ${o.name} failed`, e); return false; } };
    const [inbox, ...others] = outlets(env, db, () => { again = true; }), stored = await send(inbox!), rest = Promise.all(again ? [] : others.map(send));
    if (ctx) ctx.waitUntil(rest); else await rest;
    return stored ? card : null;
  }
  const cardKept = async (db: D1Database, id: string): Promise<boolean> => (await db.prepare("SELECT id FROM hand_offs WHERE id = ?").bind(id).first()) !== null;

  function outlets(env: AppEnv, db: D1Database, onSecond: () => void) {
    const store = { save: async (c: HandOffCard) => { const r = await db.prepare("INSERT INTO hand_offs (id, session_id, time_utc, reason, conversation, pages_consulted) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(c.id, c.session_id, c.time_utc, c.reason, JSON.stringify(c.conversation), JSON.stringify(c.pages_consulted)).run(); if (!took(r)) onSecond(); } };
    const wanted = ["inbox", ...(env.HANDOFF_OUTLETS ?? "inbox").split(",").map((s) => s.trim()).filter((s) => s && s !== "inbox")];
    const mail = env.EMAIL, to = env.HANDOFF_EMAIL_TO, from = env.HANDOFF_EMAIL_FROM;
    const email = mail && to && from ? { send: async (m: unknown) => { await mail.send(m); }, to, from } : undefined;
    const made: ReturnType<typeof createOutlets> = [];
    for (const name of wanted) {
      try { made.push(...createOutlets({ outlets: [name], webhookUrl: env.HANDOFF_WEBHOOK_URL, email }, { store })); } catch (e) { console.error(`hand-off outlet ${name} is switched on but not set up`, e); }
    }
    return made;
  }

  /** The saved answers were written for one set of documents. When a quote is no longer on its page, the saved answers go, and the ones that found nothing with them; asking for a person stays. */
  async function examplesThatHold(db: D1Database): Promise<ExampleGroup[]> {
    const cites = EXAMPLE_GROUPS.flatMap((g) => g.items).flatMap((i) => i.saved.parts).flatMap((p) => p.citations);
    try {
      const pages = new Map((await pagesFor(db, cites as unknown as Chunk[])).map((p) => [`${p.doc_id}:${p.page}`, p.text]));
      if (cites.every((c) => quoteAppearsOnPage(c.quote, pages.get(`${c.doc_id}:${c.page}`) ?? ""))) return EXAMPLE_GROUPS;
    } catch (e) { console.error("the examples could not be checked", e); return EXAMPLE_GROUPS; }
    return EXAMPLE_GROUPS.filter((g) => g.items.every((i) => i.saved.status === "handoff"));
  }

  async function route(req: Request, env: AppEnv, ctx?: Later): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const db = env.DB;
    const now = deps.now();
    const harness = authorised(req, env);
    const needKey = () => (harness ? null : json({ message: "This needs the harness key." }, 401));

    if (req.method === "POST" && (path === "/api/ask" || path === "/api/handoff" || path === "/api/safety") && !harness && !fromOwnPage(req)) return json({ message: "Questions come from the demo's own page." }, 403);
    if (req.method === "POST" && path === "/api/ask") return ask(req, env, ctx);

    // The page asks this beside every question, so the safety line shows at once and does not wait for the answer. No model, no database, nothing counted or stored.
    if (req.method === "POST" && path === "/api/safety") {
      const { question } = (await readJson<{ question?: unknown }>(req)) ?? {};
      const danger = typeof question === "string" && question.length <= 300 ? maybeDanger(question) : null;
      return json({ safety: danger ? safetyLine(danger, question as string) : null });
    }

    if (req.method === "POST" && path === "/api/retrieve") {
      const no = needKey(); if (no) return no;
      const { question, more, have } = (await readJson<{ question?: string; more?: unknown; have?: unknown }>(req)) ?? {};
      if (!question) return json({ message: "A question is needed." }, 400);
      // With `more` (a phrase) and `have` (the first chunk ids) it is the second search of SPEC 3.1 step 5b: the first chunks in their order, the new ones after, the last-pass prompt.
      let second = false, chunks: Chunk[];
      if (more !== undefined) {
        if (typeof more !== "string" || more.trim() === "" || !Array.isArray(have) || have.some((x) => typeof x !== "string")) return json({ message: "A second search needs a phrase (more) and the first chunk ids (have)." }, 400);
        const all = await passages(env, question);
        const byId = new Map(all.map((c) => [c.id, c]));
        const first = (have as string[]).map((id) => byId.get(id)).filter((c): c is Chunk => c !== undefined);
        chunks = await findMore(more.replace(/\s+/g, " ").trim().slice(0, 200), first, all, finder(env));
        second = true;
      } else chunks = await findChunks(question, await passages(env, question), finder(env));
      // The same 6 chunks and the same prompt the answer path builds, plus the page text the verify step reads: a working-model run (SPEC 7.4)
      // sends this prompt to its own model on the Mac and checks the reply with the same verify module. Harness key only; nothing is written.
      return json({
        retrieved: chunks.map((c) => ({ chunk_id: c.id, doc_id: c.doc_id, page: c.page })),
        prompt: { version: PROMPT_VERSION, ...buildPrompt(question, chunks, { final: second, today: now }) },
        today: now.toISOString(), second_check: env.SECOND_CHECK === "on",
        chunks,
        pages: await pagesFor(db, chunks),
      });
    }

    const log = /^\/api\/log\/([^/]+)$/.exec(path);
    if (req.method === "GET" && log) {
      const no = needKey(); if (no) return no;
      const r = await db.prepare("SELECT * FROM answer_log WHERE request_id = ?").bind(decodeURIComponent(log[1]!)).first<Record<string, unknown>>();
      if (!r) return json({ message: "No such request." }, 404);
      return json({ ...r, sources: JSON.parse(r.sources as string), retrieved_chunk_ids: JSON.parse(r.retrieved_chunk_ids as string) });
    }

    if (req.method === "GET" && path === "/api/examples") return json({ groups: await examplesThatHold(db) });

    if (req.method === "GET" && path === "/api/status") {
      const day = dayUtc(now);
      const st = await state(db, ["standby_since", "paused_day", "money_out", "checked_at", "check_ok"]);
      // What is set aside for questions being answered now is not used up.
      const demoUsed = (await db.prepare("SELECT COALESCE(SUM(CASE bucket WHEN 'demo' THEN neurons ELSE -neurons END), 0) AS neurons FROM daily_counters WHERE day_utc = ? AND (bucket = 'demo' OR bucket LIKE 'held:%')").bind(day).first<{ neurons: number }>())?.neurons ?? 0;
      // The same rule as the ask path: paused when the next question would not fit under the demo's ceiling.
      // This visitor's live questions left today (read only: nothing is written, and the visitor's key is the same keyed hash as on the ask path).
      const vkey = await visitorOf(req, day, env);
      const counts = (await db.prepare("SELECT visitor_hash, questions FROM visitor_days WHERE day_utc = ? AND visitor_hash IN (?, ?)").bind(day, vkey, everyone("demo")).all<{ visitor_hash: string; questions: number }>()).results;
      const countOf = (key: string) => counts.find((r) => r.visitor_hash === key)?.questions ?? 0, asked = countOf(vkey), broke = moneyOut(st, now);
      const paused = broke !== null || allowanceOut(env, st, day) || countOf(everyone("demo")) >= (liveCap(env) ?? Infinity) || demoUsed + firstNeurons(env, deps.chat.id) > needNumber(env, "DEMO_DAILY_NEURON_CAP");
      return json({ state: !harness && elsewhere(req, deps.chat) ? "elsewhere" : paused ? "paused" : st.has("standby_since") ? "standby" : "ok", back_at: broke ? broke.back_at : nextReset(now), standby_since: st.get("standby_since") ?? null, checked_at: st.get("checked_at") ?? null, check_ok: st.has("check_ok") ? st.get("check_ok") === "true" : null, live_left: Math.max(0, needNumber(env, "VISITOR_DAILY_QUESTIONS") - asked) });
    }

    if (req.method === "POST" && path === "/api/check-result") {
      const no = needKey(); if (no) return no;
      const b = (await readJson<{ ok?: unknown; at?: unknown }>(req)) ?? {};
      if (typeof b.ok !== "boolean" || typeof b.at !== "string") return json({ message: "ok (true or false) and at (a time) are needed." }, 400);
      await db.batch([setState(db, "checked_at", b.at, now), setState(db, "check_ok", String(b.ok), now)]);
      return json({ saved: true });
    }

    if (req.method === "POST" && path === "/api/handoff") {
      const b = await readJson<{ session_id?: unknown; example_id?: unknown; question?: unknown; request_id?: unknown }>(req);
      if (!b) return json({ message: "The request is not valid JSON." }, 400);
      const session = typeof b.session_id === "string" && SESSION_ID.test(b.session_id) ? b.session_id : "";
      // A saved hand-off example (SPEC 3.1 step 2), or the visitor's own typed question handed to a person ("Talk to a person" after a miss): no model call, no Neurons;
      // the card is the visitor's own. Only the two saved hand-off examples can make an example card; a typed question is kept in the visitor's own words.
      const known = typeof b.example_id === "string" ? EXAMPLE_GROUPS.flatMap((g) => g.items).find((x) => x.id === b.example_id) : undefined;
      const example = known?.saved.status === "handoff" ? known : undefined;
      const typed = typeof b.question === "string" ? b.question.trim() : "";
      if (!example && typeof b.question === "string" && (typed === "" || typed.length > 300)) return json({ message: "The question must be between 1 and 300 characters." }, 400);
      if (example || typed) {
        if (!session) return json({ message: "A person is offered after two questions in a row that are not in the documents." }, 409);
        // Only a question that was really asked here, or an example, can be handed over: the log knows it by its number (retest row 42).
        const asked = example || known || (typeof b.request_id === "string" && (await db.prepare("SELECT question FROM answer_log WHERE request_id = ? AND caller = 'visitor'").bind(b.request_id).first<{ question: string }>())?.question === typed);
        if (!asked) return json({ message: "Ask your question first. Then you can pass it to a person." }, 409);
        const reason: CardReason = example?.saved.reason ?? "asked", message = HANDOFF_LINES[reason];
        // What the assistant had answered goes with the question, always in the server's own copy: the text is never taken from the browser.
        const last = !example && typeof b.request_id === "string" ? (JSON.parse((await state(db, [`last:${session}`])).get(`last:${session}`) ?? "null") as Last | null) : null;
        const before: Omit<Last, "request_id"> | null = last && last.request_id === b.request_id ? last
          : !example && known ? { conversation: [{ role: "user", text: known.question }, { role: "assistant", text: known.saved.message ?? known.saved.parts.map((p) => p.text).join("\n") }], pages: [...new Set(known.saved.parts.flatMap((p) => p.citations).map(pageRef))] } : null;
        const conversation: HandOffCard["conversation"] = [...(before?.conversation ?? [{ role: "user", text: example ? example.question : typed }]), { role: "assistant", text: message }];
        const fresh: NewCard = { session_id: session, time_utc: now.toISOString(), reason, conversation, pages_consulted: before?.pages ?? [] };
        if (!(await cardKept(db, await cardId(fresh))) && !(await cardAllowed(req, env, session, now, known ? "cards-example" : "cards-all"))) return json({ message: "That is enough hand-offs for today. Questions still work." }, 429);
        const saved = await deliver(env, db, fresh, ctx);
        if (!saved) return json({ message: MESSAGES.error }, 502);
        return json({ message, card: saved });
      }
      const raw = session ? (await state(db, [`miss:${session}`])).get(`miss:${session}`) : undefined;
      const miss: Miss | null = raw ? JSON.parse(raw) : null;
      if (!miss || miss.count < 2) return json({ message: "A person is offered after two questions in a row that are not in the documents." }, 409);
      if (!(await cardAllowed(req, env, session, now))) return json({ message: "That is enough hand-offs for today. Questions still work." }, 429);
      const fresh: NewCard = { session_id: session, time_utc: now.toISOString(), reason: "repeated_not_found", conversation: miss.conversation, pages_consulted: miss.pages };
      const card = await deliver(env, db, fresh, ctx);
      if (!card) return json({ message: MESSAGES.error }, 502); // the offer stays open
      await db.prepare("DELETE FROM service_state WHERE key = ?").bind(`miss:${session}`).run();
      return json({ message: HANDOFF_LINES.repeated_not_found, card });
    }

    if (req.method === "GET" && path === "/api/handoffs") {
      const given = url.searchParams.get("session_id") ?? "";
      const session = SESSION_ID.test(given) ? given : "";
      const rows = session ? (await db.prepare("SELECT id, session_id, time_utc, reason, conversation, pages_consulted FROM hand_offs WHERE session_id = ? ORDER BY time_utc DESC").bind(session).all<Record<string, string>>()).results : [];
      const own = rows.map((r) => ({ ...r, conversation: JSON.parse(r.conversation!), pages_consulted: JSON.parse(r.pages_consulted!) }) as unknown as HandOffCard);
      return json(inboxFor(own, session));
    }

    if (req.method === "POST" && path === "/api/admin/purge") {
      const no = needKey(); if (no) return no;
      return json(await purgeExpired(db, now));
    }

    const doc = /^\/api\/admin\/documents(?:\/(\d{1,6}))?$/.exec(path);
    if (doc && env.LOAD_DOCUMENTS === "on") {
      const no = needKey(); if (no) return no;
      const id = Number(doc[1]), stores = { db, embedder: deps.embedder, store: deps.store };
      if (req.method === "GET" && !doc[1]) return json({ documents: await loadedDocuments(db) });
      if (req.method === "DELETE" && id > 0) return json(await removeDocument(id, stores));
      if (req.method === "PUT" && id > 0) {
        const { pages } = ((await req.json().catch(() => null)) ?? {}) as { pages?: unknown };
        if (!Array.isArray(pages) || pages.length === 0 || pages.some((p) => typeof p !== "string") || !pages.some((p) => p.trim())) return json({ message: "The text of its pages is needed, in order." }, 400);
        if (tooLarge(pages)) return json({ message: "This document has too much text for one. Split it in two." }, 413);
        return json(await putDocument(id, pages, stores));
      }
    }

    if (path.startsWith("/api/")) return json({ message: "No such route." }, 404);
    if (/^\/case-study\/?$/.test(path)) return new Response(null, { status: 301, headers: { location: CASE_STUDY_URL } });
    if (!env.ASSETS) return new Response("Not found", { status: 404 });
    // A path with a file extension is a file: the asset store answers, and a missing one is a plain 404. Any other path is a page of the app.
    if ((req.method === "GET" || req.method === "HEAD") && !/\.[A-Za-z0-9]+$/.test(path)) {
      const shell = await env.ASSETS.fetch(new Request(new URL("/", req.url), { headers: req.headers }));
      const headers = new Headers(shell.headers);
      headers.set("cache-control", PAGE_CACHE);
      return new Response(shell.body, { status: PAGE_ROUTE.test(path) ? shell.status : 404, headers });
    }
    return env.ASSETS.fetch(req);
  }

  return { fetch: async (req, env, ctx) => withSecurityHeaders(await route(req, env, ctx).catch((e) => { console.error(e); return json({ message: MESSAGES.error }, 500); })) };
}

