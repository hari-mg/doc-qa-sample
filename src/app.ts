// The Worker's application: routes, limits, logging (SPEC 3, 9, 10).
// `createApp(deps)` takes its model, embedder, re-ranker and vector store as arguments, so tests run it with fakes
// against the real local D1 (the same shape Agam uses). Every cap is read before any write (SPEC 9, check before write).
import prices from "../config/prices.json" with { type: "json" };
import { ANSWER_SCHEMA, buildPrompt, parseModelAnswer, PROMPT_VERSION } from "./answer.ts";
import { createPoolMeter } from "./adapters/index.ts";
import { chatNeurons, dayUtc, estimateNeurons, failedCallNeurons, harnessGate, poolConfigFromEnv, resetText, visitorKey, type PoolMeter, type Prices } from "./caps.ts";
import { BadOutput, ModelGone, QuotaExceeded } from "./errors.ts";
import { createOutlets, inboxFor, type HandOffCard } from "./handoff.ts";
import { EXAMPLE_GROUPS } from "./examples.ts";
import { purgeExpired } from "./retention.ts";
import { findChunks, findMore } from "./retrieval.ts";
import { verifyAnswer } from "./verify.ts";
import type { ChatModel, Embedder, Reranker, VectorStore } from "./ports/model.ts";
import type { Chunk, PageText, Status } from "./types.ts";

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
  ACCOUNT_POOL_NEURONS: string; POOL_RESERVE_NEURONS: string; DAILY_CHECK_RESERVE_NEURONS: string; OTHER_DEMOS_NEURON_CEILING: string; POOL_METER: string;
  HANDOFF_OUTLETS?: string; HANDOFF_WEBHOOK_URL?: string; CHAT_MAX_OUTPUT_TOKENS?: string };

const PRICES = prices as unknown as Prices;
/** A typical prompt (system rules plus six excerpts), used where no real prompt exists yet, such as the status line's "would the next question fit?". */
const TYPICAL_PROMPT_CHARS = 9_000;
/** A visitor's session id is a random id the browser makes. Anything shorter or odder is treated as "no session", never as a shared one. */
const SESSION_ID = /^[A-Za-z0-9_-]{8,80}$/;
/** A visit can make at most this many saved hand-off cards (a guard against filling the table). */
const MAX_CARDS_PER_SESSION = 10;
const MAX_CARDS_PER_VISITOR_DAY = 20;
// The app's own page routes (client router in public/app.js): the Worker answers these with the app, so a reload or an outside link works (SPEC 3, audit of batch 3).
const PAGE_ROUTE = /^\/(documents(\/\d+\/\d+)?|report(\/[\w.-]+)?|inbox|how-it-works)?\/?$/;
/** The demo's old Case study page (retired 2026-12-22): links that already exist go to the case study on the site. */
const CASE_STUDY_URL = "https://hariharanmohan.com/samples/doc-qa/";
/** A model that is not on Cloudflare (a fake, a local model, a client's own) is priced as the demo's default model so the caps behave the same everywhere. */
const STAND_IN_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MESSAGES = {
  paused: (now: Date) => `Live questions are paused for today. They restart in ${resetText(now)}. The examples still work.`,
  limit: (n: number, now: Date) => `You've used today's ${n} live questions. They reset in ${resetText(now)}. The examples still work.`,
  error: "Something went wrong on our side. Try again, or try an example.",
  notInDocuments: "That is not in the documents.",
  handoff: "I'll pass this to the support team. (In this demo nothing is sent: your hand-off appears in the Staff inbox.)",
};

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
  try { const v = await req.json(); return v !== null && typeof v === "object" ? (v as T) : null; } catch { return null; }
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

function priceModel(chatId: string): string {
  const [provider, ...rest] = chatId.split(":");
  const model = rest.join(":");
  if (PRICES.chat[model]) return model;
  if (provider === "workers-ai") throw new Error(`no price for ${model} in config/prices.json`); // a misconfiguration, never a guess
  return STAND_IN_MODEL;
}

async function state(db: D1Database, keys: string[]): Promise<Map<string, string>> {
  const rows = await db.prepare(`SELECT key, value FROM service_state WHERE key IN (${keys.map(() => "?").join(",")})`).bind(...keys).all<{ key: string; value: string }>();
  return new Map(rows.results.map((r) => [r.key, r.value]));
}
const setState = (db: D1Database, key: string, value: string, now: Date) =>
  db.prepare("INSERT INTO service_state (key, value, updated_utc) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_utc = excluded.updated_utc").bind(key, value, now.toISOString());

type Miss = { count: number; conversation: HandOffCard["conversation"]; pages: string[] };
const pageRef = (c: { doc_id: number; page: number }) => `d${String(c.doc_id).padStart(2, "0")}:p${c.page}`;

export function createApp(deps: Deps): { fetch(req: Request, env: AppEnv): Promise<Response> } {
  // No `scheduled` handler: there is no cron (SPEC 10.1, revised 2026-12-13). The 30-day clean-up is `POST /api/admin/purge`, called by the GitHub daily check.

  const allChunks = async (db: D1Database): Promise<Chunk[]> => (await db.prepare("SELECT id, doc_id, page, heading, text FROM chunks").all<Chunk>()).results;
  async function retrieve(question: string, db: D1Database): Promise<Chunk[]> {
    return findChunks(question, await allChunks(db), deps);
  }
  /** The second search (SPEC 3.1 step 5b): the first chunks, then up to four the phrase finds that they lacked. Used by the answer path and by POST /api/retrieve, so a working-model run sees the same chunks. */
  async function retrieveMore(phrase: string, have: Chunk[], db: D1Database): Promise<Chunk[]> {
    return findMore(phrase, have, await allChunks(db), deps);
  }

  async function pagesFor(db: D1Database, chunks: Chunk[]): Promise<PageText[]> {
    const wanted = [...new Map(chunks.map((c) => [`${c.doc_id}:${c.page}`, c])).values()];
    if (wanted.length === 0) return [];
    const where = wanted.map(() => "(doc_id = ? AND page = ?)").join(" OR ");
    return (await db.prepare(`SELECT doc_id, page, text FROM pages WHERE ${where}`).bind(...wanted.flatMap((c) => [c.doc_id, c.page])).all<PageText>()).results;
  }

  /** The answer path: checks first (reads only), then find, then the model call, then one batch of writes (SPEC 3.1, 3.4, 9). */
  async function ask(req: Request, env: AppEnv): Promise<Response> {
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
    const perVisitor = needNumber(env, "VISITOR_DAILY_QUESTIONS");
    const cfg = poolConfigFromEnv(env);
    const maxOut = optionalNumber(env, "CHAT_MAX_OUTPUT_TOKENS", 700);

    let vkey = "";
    if (!harness) {
      vkey = await visitorKey(req.headers.get("cf-connecting-ip") ?? "0.0.0.0", req.headers.get("user-agent") ?? "", day, env.VISITOR_SECRET);
      if (inFlight.has(vkey)) return json({ message: "One question at a time. Wait for the answer, then ask again." }, 409);
      inFlight.add(vkey); // checked and taken with no await in between, so two quick taps cannot both pass
    }
    try {
      // 1. Reads only: the visitor's allowance, today's counters, the service state. Over a limit: turned away, nothing written, no model Neurons spent.
      const visitorQuestions = harness ? 0 : (await db.prepare("SELECT questions FROM visitor_days WHERE day_utc = ? AND visitor_hash = ?").bind(day, vkey).first<{ questions: number }>())?.questions ?? 0;
      if (!harness && visitorQuestions >= perVisitor) return json({ message: MESSAGES.limit(perVisitor, now), live_left: 0 }, 429);
      const rows = (await db.prepare("SELECT bucket, neurons FROM daily_counters WHERE day_utc = ?").bind(day).all<{ bucket: string; neurons: number }>()).results;
      const used = (b: string) => rows.find((r) => r.bucket === b)?.neurons ?? 0;
      const st = await state(db, ["standby_since", "paused_day", ...(session ? [`miss:${session}`] : [])]);
      if (st.get("paused_day") === day) return json({ message: MESSAGES.paused(now), paused: true, reason: "account_quota" }, 503); // the account's allowance is out: no call, no write
      const own = rows.reduce((s, r) => s + r.neurons, 0);
      let others = 0;
      if (kind !== "demo") {
        try { others = await (deps.pool ?? createPoolMeter(env as unknown as Record<string, unknown>)).othersUsedToday(day, own); } catch {
          return json({ message: MESSAGES.paused(now), paused: true, reason: "pool_unknown" }, 503); // the meter fails closed
        }
      }
      let chat = deps.chat;
      /** The gate for one more attempt, given what this request has already been charged. Null means go ahead. */
      const refuse = (estimate: number, charged: number): { reason: string } | null => {
        if (kind === "demo") return used("demo") + charged + estimate > cfg.demoCeiling ? { reason: "demo_cap" } : null;
        const g = harnessGate(kind === "check" ? "daily_check" : "run", estimate, cfg, { ownUsedToday: own + charged, harnessUsedToday: used("harness") + (kind === "harness" ? charged : 0), checkUsedToday: used("check") + (kind === "check" ? charged : 0), othersUsedToday: others });
        return g.ok ? null : { reason: g.reason };
      };
      const pausedBody = (reason: string) => json({ message: MESSAGES.paused(now), paused: true, reason }, 503);
      // Before any embedding is paid for: would a typical question fit under the cap? (The exact estimate is checked again once the prompt is built.)
      const early = refuse(estimateNeurons(priceModel(chat.id), TYPICAL_PROMPT_CHARS, maxOut, PRICES), 0);
      if (early) return pausedBody(early.reason);

      // 2. Find (embedding, keyword list, fusion, re-ranking) and build the prompt.
      let chunks: Chunk[];
      try { chunks = await retrieve(question, db); } catch (e) {
        if (e instanceof QuotaExceeded) return pausedBody("account_quota"); // the model call that follows would fail the same way; nothing written
        return json({ message: MESSAGES.error }, 502);
      }
      const { system, user } = buildPrompt(question, chunks);
      const promptChars = system.length + user.length;
      let retrieved = chunks.map((c) => ({ chunk_id: c.id, doc_id: c.doc_id, page: c.page }));
      const estimate = () => estimateNeurons(priceModel(chat.id), promptChars, maxOut, PRICES);

      // 3. Answer: one retry for a failed call or an unusable reply; each attempt is gated and charged (SPEC 9).
      let charged = 0;
      let usedStandby = false;
      let result: { raw: ReturnType<typeof parseModelAnswer>; usage: { inputTokens: number; outputTokens: number }; model: string } | null = null;
      let failure: { reason: string } | "error" | null = null;
      let quota = false;
      for (let attempt = 1; attempt <= 2 && !result && !failure; attempt++) {
        const blocked = refuse(estimate(), charged);
        if (blocked) { failure = blocked; break; }
        let reply;
        try {
          reply = await chat.chat({ system, messages: [{ role: "user", content: user }], maxOutputTokens: maxOut, temperature: 0, jsonSchema: ANSWER_SCHEMA });
        } catch (e) {
          charged += failedCallNeurons(e, priceModel(chat.id), promptChars, maxOut, PRICES);
          if (e instanceof QuotaExceeded) { quota = true; failure = { reason: "account_quota" }; break; }
          if (e instanceof ModelGone && deps.standbyChat && !usedStandby) { chat = deps.standbyChat; usedStandby = true; attempt--; continue; }
          if (e instanceof ModelGone) { failure = "error"; break; }
          continue;
        }
        charged += chatNeurons(priceModel(chat.id), reply.usage, PRICES);
        try { result = { raw: parseModelAnswer(reply.text), usage: reply.usage, model: chat.id }; } catch (e) {
          if (!(e instanceof BadOutput)) throw e; // an unusable reply: tried once more
        }
      }

      // 3b. Second search (SPEC 3.1 step 5b, p4): the model named a fact the excerpts refer to but do not show (H15: the price page never came up).
      // Search once more for that phrase and ask once more with the new excerpts added. One extra round at most, gated and charged like the first;
      // any failure here keeps the first answer, which is a complete answer in itself.
      let secondSearch: { query: string; added: string[]; kept_first?: string } | null = null;
      if (result && result.raw.missing && result.raw.status !== "handoff") {
        const query = result.raw.missing;
        const keepFirst = (why: string) => { secondSearch = { query, added: [], kept_first: why }; };
        let more: Chunk[] = [];
        try { more = await retrieveMore(query, chunks, db); } catch (e) { if (e instanceof QuotaExceeded) quota = true; keepFirst("the second search failed"); }
        if (more.length > 0 && more.length === chunks.length && !secondSearch) keepFirst("the search found nothing new");
        if (more.length > chunks.length && !quota) {
          const next = buildPrompt(question, more, { final: true });
          const nextChars = next.system.length + next.user.length;
          if (refuse(estimateNeurons(priceModel(chat.id), nextChars, maxOut, PRICES), charged)) keepFirst("the cap left no room for a second call");
          else {
            let reply: Awaited<ReturnType<ChatModel["chat"]>> | undefined;
            try {
              reply = await chat.chat({ system: next.system, messages: [{ role: "user", content: next.user }], maxOutputTokens: maxOut, temperature: 0, jsonSchema: ANSWER_SCHEMA });
            } catch (e) {
              charged += failedCallNeurons(e, priceModel(chat.id), nextChars, maxOut, PRICES);
              if (e instanceof QuotaExceeded) quota = true;
              keepFirst("the second model call failed");
            }
            if (reply) {
              charged += chatNeurons(priceModel(chat.id), reply.usage, PRICES);
              result.usage = { inputTokens: result.usage.inputTokens + reply.usage.inputTokens, outputTokens: result.usage.outputTokens + reply.usage.outputTokens };
              try {
                result.raw = parseModelAnswer(reply.text);
                secondSearch = { query, added: more.slice(chunks.length).map((c) => c.id) };
                chunks = more;
                retrieved = chunks.map((c) => ({ chunk_id: c.id, doc_id: c.doc_id, page: c.page }));
              } catch (e) { if (!(e instanceof BadOutput)) throw e; keepFirst("the second reply was unusable"); } // the first answer stands
            }
          }
        }
      }

      // 4. Write once, after the call: counters, the visitor's count (a call that spent Neurons counts, answered or not), the log, the state.
      const writes: D1PreparedStatement[] = [];
      if (charged > 0 || result) writes.push(db.prepare("INSERT INTO daily_counters (day_utc, bucket, neurons, questions) VALUES (?, ?, ?, ?) ON CONFLICT(day_utc, bucket) DO UPDATE SET neurons = neurons + excluded.neurons, questions = questions + excluded.questions").bind(day, kind, charged, result ? 1 : 0));
      if (!harness && (charged > 0 || result)) writes.push(db.prepare("INSERT INTO visitor_days (day_utc, visitor_hash, questions) VALUES (?, ?, 1) ON CONFLICT(day_utc, visitor_hash) DO UPDATE SET questions = questions + 1").bind(day, vkey));
      if (quota) writes.push(setState(db, "paused_day", day, now));
      if (usedStandby && !st.has("standby_since")) writes.push(setState(db, "standby_since", day, now));
      if (!usedStandby && result && st.has("standby_since")) writes.push(db.prepare("DELETE FROM service_state WHERE key = 'standby_since'"));
      if (!result) {
        if (writes.length > 0) await db.batch(writes);
        if (failure && failure !== "error") return pausedBody(failure.reason);
        return json({ message: MESSAGES.error }, 502);
      }

      const verified = verifyAnswer(result.raw, chunks, await pagesFor(db, chunks));
      const requestId = crypto.randomUUID();
      const sources = [...new Map(verified.parts.flatMap((p) => p.citations).map((c) => [`${c.doc_id}:${c.page}`, { doc_id: c.doc_id, page: c.page }])).values()];
      const latency = Date.now() - started;
      writes.push(db.prepare("INSERT INTO answer_log (request_id, time_utc, caller, question, status, sources, retrieved_chunk_ids, input_tokens, output_tokens, neurons, model, latency_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(requestId, now.toISOString(), kind === "demo" ? "visitor" : kind, question, verified.status, JSON.stringify(sources), JSON.stringify(chunks.map((c) => c.id)), result.usage.inputTokens, result.usage.outputTokens, charged, result.model, latency));

      // Two misses in a row offer a person (3.2): the session's counter is kept in service_state, for visitors only.
      const missKey = `miss:${session}`;
      const miss: Miss | null = session && st.has(missKey) ? JSON.parse(st.get(missKey)!) : null;
      let message: string | undefined;
      let card: HandOffCard | null = null;
      if (verified.status === "not_in_documents") {
        if (session) {
          const next: Miss = { count: (miss?.count ?? 0) + 1, conversation: [...(miss?.conversation ?? []), { role: "user", text: question }, { role: "assistant", text: MESSAGES.notInDocuments }], pages: [...new Set([...(miss?.pages ?? []), ...chunks.map(pageRef)])] };
          writes.push(setState(db, missKey, JSON.stringify(next), now));
        }
        message = MESSAGES.notInDocuments;
      } else if (miss) writes.push(db.prepare("DELETE FROM service_state WHERE key = ?").bind(missKey));
      if (verified.status === "handoff") {
        const asked = /\b(talk|speak|chat|connect)\b.*\b(person|human|someone|somebody|agent|staff|representative|manager)\b|\b(real|live) (person|human|agent)\b|\bhuman\b/i.test(question);
        card = { id: crypto.randomUUID(), session_id: session ?? "", time_utc: now.toISOString(), reason: asked ? "asked" : "listed_topic", conversation: [{ role: "user", text: question }, { role: "assistant", text: MESSAGES.handoff }], pages_consulted: [...new Set(chunks.map(pageRef))] };
        message = MESSAGES.handoff;
      }
      await db.batch(writes);
      // A card is kept and delivered only for a visitor's own session. A harness run or the daily check must never page a real helpdesk.
      if (card && session) await deliver(env, db, card);

      return json({
        request_id: requestId, status: verified.status, parts: verified.parts, message, model: result.model,
        usage: result.usage, neurons: charged, latency_ms: latency, dropped: verified.dropped,
        ...(harness ? { retrieved, ...(secondSearch ? { second_search: secondSearch } : {}) } : { live_left: Math.max(0, perVisitor - visitorQuestions - 1) }),
      });
    } finally {
      if (vkey) inFlight.delete(vkey);
    }
  }

  /** Hands a card to every outlet that is switched on. The inbox is always on; a failing outlet is logged, never shown to the visitor (the answer is already saved). */
  async function deliver(env: AppEnv, db: D1Database, card: HandOffCard): Promise<void> {
    for (const o of outlets(env, db)) { try { await o.deliver(card); } catch (e) { console.error(`hand-off outlet ${o.name} failed`, e); } }
  }

  function outlets(env: AppEnv, db: D1Database) {
    const store = { save: async (c: HandOffCard) => { await db.prepare("INSERT INTO hand_offs (id, session_id, time_utc, reason, conversation, pages_consulted) VALUES (?,?,?,?,?,?)").bind(c.id, c.session_id, c.time_utc, c.reason, JSON.stringify(c.conversation), JSON.stringify(c.pages_consulted)).run(); } };
    const wanted = ["inbox", ...(env.HANDOFF_OUTLETS ?? "inbox").split(",").map((s) => s.trim()).filter((s) => s && s !== "inbox")];
    const made: ReturnType<typeof createOutlets> = [];
    for (const name of wanted) {
      try { made.push(...createOutlets({ outlets: [name], webhookUrl: env.HANDOFF_WEBHOOK_URL }, { store })); } catch (e) { console.error(`hand-off outlet ${name} is switched on but not set up`, e); }
    }
    return made;
  }

  async function route(req: Request, env: AppEnv): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const db = env.DB;
    const now = deps.now();
    const harness = authorised(req, env);
    const needKey = () => (harness ? null : json({ message: "This needs the harness key." }, 401));

    if (req.method === "POST" && path === "/api/ask") return ask(req, env);

    if (req.method === "POST" && path === "/api/retrieve") {
      const no = needKey(); if (no) return no;
      const { question, more, have } = (await readJson<{ question?: string; more?: unknown; have?: unknown }>(req)) ?? {};
      if (!question) return json({ message: "A question is needed." }, 400);
      // With `more` (a phrase) and `have` (the first chunk ids) it is the second search of SPEC 3.1 step 5b: the first chunks in their order, the new ones after, the last-pass prompt.
      let second = false, chunks: Chunk[];
      if (more !== undefined) {
        if (typeof more !== "string" || more.trim() === "" || !Array.isArray(have) || have.some((x) => typeof x !== "string")) return json({ message: "A second search needs a phrase (more) and the first chunk ids (have)." }, 400);
        const all = await allChunks(db);
        const byId = new Map(all.map((c) => [c.id, c]));
        const first = (have as string[]).map((id) => byId.get(id)).filter((c): c is Chunk => c !== undefined);
        chunks = await findMore(more.replace(/\s+/g, " ").trim().slice(0, 120), first, all, deps);
        second = true;
      } else chunks = await retrieve(question, db);
      // The same 6 chunks and the same prompt the answer path builds, plus the page text the verify step reads: a working-model run (SPEC 7.4)
      // sends this prompt to its own model on the Mac and checks the reply with the same verify module. Harness key only; nothing is written.
      return json({
        retrieved: chunks.map((c) => ({ chunk_id: c.id, doc_id: c.doc_id, page: c.page })),
        prompt: { version: PROMPT_VERSION, ...buildPrompt(question, chunks, { final: second }) },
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

    if (req.method === "GET" && path === "/api/examples") return json({ groups: EXAMPLE_GROUPS });

    if (req.method === "GET" && path === "/api/status") {
      const day = dayUtc(now);
      const st = await state(db, ["standby_since", "paused_day", "checked_at", "check_ok"]);
      const demoUsed = (await db.prepare("SELECT neurons FROM daily_counters WHERE day_utc = ? AND bucket = 'demo'").bind(day).first<{ neurons: number }>())?.neurons ?? 0;
      // The same rule as the ask path: paused when the next typical question would not fit under the demo's ceiling.
      const paused = st.get("paused_day") === day || demoUsed + estimateNeurons(priceModel(deps.chat.id), TYPICAL_PROMPT_CHARS, optionalNumber(env, "CHAT_MAX_OUTPUT_TOKENS", 700), PRICES) > needNumber(env, "DEMO_DAILY_NEURON_CAP");
      // This visitor's live questions left today (read only: nothing is written, and the visitor's key is the same keyed hash as on the ask path).
      const vkey = await visitorKey(req.headers.get("cf-connecting-ip") ?? "0.0.0.0", req.headers.get("user-agent") ?? "", day, env.VISITOR_SECRET);
      const asked = (await db.prepare("SELECT questions FROM visitor_days WHERE day_utc = ? AND visitor_hash = ?").bind(day, vkey).first<{ questions: number }>())?.questions ?? 0;
      return json({ state: paused ? "paused" : st.has("standby_since") ? "standby" : "ok", standby_since: st.get("standby_since") ?? null, checked_at: st.get("checked_at") ?? null, check_ok: st.has("check_ok") ? st.get("check_ok") === "true" : null, live_left: Math.max(0, needNumber(env, "VISITOR_DAILY_QUESTIONS") - asked) });
    }

    if (req.method === "POST" && path === "/api/check-result") {
      const no = needKey(); if (no) return no;
      const b = (await readJson<{ ok?: unknown; at?: unknown }>(req)) ?? {};
      if (typeof b.ok !== "boolean" || typeof b.at !== "string") return json({ message: "ok (true or false) and at (a time) are needed." }, 400);
      await db.batch([setState(db, "checked_at", b.at, now), setState(db, "check_ok", String(b.ok), now)]);
      return json({ saved: true });
    }

    if (req.method === "POST" && path === "/api/handoff") {
      const b = await readJson<{ session_id?: unknown; example_id?: unknown; question?: unknown }>(req);
      if (!b) return json({ message: "The request is not valid JSON." }, 400);
      const session = typeof b.session_id === "string" && SESSION_ID.test(b.session_id) ? b.session_id : "";
      // A saved hand-off example (SPEC 3.1 step 2), or the visitor's own typed question handed to a person ("Talk to a person" after a miss): no model call, no Neurons;
      // the card is the visitor's own. Only the two saved hand-off examples can make an example card; a typed question is kept in the visitor's own words.
      const example = typeof b.example_id === "string" ? EXAMPLE_GROUPS.flatMap((g) => g.items).find((x) => x.id === b.example_id && x.saved.status === "handoff") : undefined;
      const typed = typeof b.question === "string" ? b.question.trim() : "";
      if (!example && typeof b.question === "string" && (typed === "" || typed.length > 300)) return json({ message: "The question must be between 1 and 300 characters." }, 400);
      if (example || typed) {
        if (!session) return json({ message: "A person is offered after two questions in a row that are not in the documents." }, 409);
        // Two counters, each one atomic statement (a count-then-insert let parallel requests and fresh session ids through): per session, and per visitor per day.
        const day = dayUtc(now);
        const vkey = await visitorKey(req.headers.get("cf-connecting-ip") ?? "0.0.0.0", req.headers.get("user-agent") ?? "", day, env.VISITOR_SECRET);
        const take = async (key: string, cap: number) => ((await db.prepare("INSERT INTO visitor_days (day_utc, visitor_hash, questions) VALUES (?, ?, 1) ON CONFLICT(day_utc, visitor_hash) DO UPDATE SET questions = questions + 1 WHERE questions < ?").bind(day, key, cap).run()).meta.changes ?? 0) > 0;
        if (!(await take(`cards-s:${session}`, MAX_CARDS_PER_SESSION)) || !(await take(`cards-v:${vkey}`, MAX_CARDS_PER_VISITOR_DAY))) return json({ message: "That is enough hand-offs for today. Questions still work." }, 429);
        const asked = example ? example.id === "ex-talk-person" : true;
        const conversation: HandOffCard["conversation"] = [{ role: "user", text: example ? example.question : typed }, { role: "assistant", text: MESSAGES.handoff }];
        const saved: HandOffCard = { id: crypto.randomUUID(), session_id: session, time_utc: now.toISOString(), reason: asked ? "asked" : "listed_topic", conversation, pages_consulted: [] };
        await deliver(env, db, saved);
        return json({ card: saved });
      }
      const raw = session ? (await state(db, [`miss:${session}`])).get(`miss:${session}`) : undefined;
      const miss: Miss | null = raw ? JSON.parse(raw) : null;
      if (!miss || miss.count < 2) return json({ message: "A person is offered after two questions in a row that are not in the documents." }, 409);
      const card: HandOffCard = { id: crypto.randomUUID(), session_id: session, time_utc: now.toISOString(), reason: "repeated_not_found", conversation: miss.conversation, pages_consulted: miss.pages };
      await deliver(env, db, card);
      await db.prepare("DELETE FROM service_state WHERE key = ?").bind(`miss:${session}`).run();
      return json({ card });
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

    if (path.startsWith("/api/")) return json({ message: "No such route." }, 404);
    if (/^\/case-study\/?$/.test(path)) return new Response(null, { status: 301, headers: { location: CASE_STUDY_URL } });
    if (!env.ASSETS) return new Response("Not found", { status: 404 });
    // A path with a file extension is a file: the asset store answers, and a missing one is a plain 404. Any other path is a page of the app.
    if ((req.method === "GET" || req.method === "HEAD") && !/\.[A-Za-z0-9]+$/.test(path)) {
      const shell = await env.ASSETS.fetch(new Request(new URL("/", req.url), { headers: req.headers }));
      return new Response(shell.body, { status: PAGE_ROUTE.test(path) ? shell.status : 404, headers: shell.headers });
    }
    return env.ASSETS.fetch(req);
  }

  return { fetch: (req, env) => route(req, env).catch((e) => { console.error(e); return json({ message: MESSAGES.error }, 500); }) };
}

export type { Status };
