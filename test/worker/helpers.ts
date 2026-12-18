// Helpers for Worker tests: scripted fake models, a seeded index, and a request function that runs the real app
// (src/app.ts) against the real local D1. Everything here is deliberately plain so a failure names the behaviour.
import { env } from "cloudflare:workers";
import { createApp, type AppEnv, type Deps } from "../../src/app.ts";
import { createEmbedder, createInMemoryVectorStore, createReranker } from "../../src/adapters/index.ts";
import { assetsFolderSource, d1PageStore, ingestFolder } from "../../src/ingest.ts";
import { ModelGone, NotBuilt, QuotaExceeded } from "../../src/errors.ts";
import type { ChatModel } from "../../src/ports/model.ts";

export const HARNESS_KEY = "test-harness-key";
export type Reply = string | Error | ((req: Parameters<ChatModel["chat"]>[0]) => string | Error);

/** A chat model that returns scripted replies and counts its calls. */
export function scriptedChat(id: string, reply: Reply, usage = { inputTokens: 2800, outputTokens: 350 }): ChatModel & { calls: number } {
  const m = {
    id, calls: 0,
    async chat(req: Parameters<ChatModel["chat"]>[0]) {
      m.calls++;
      const r = typeof reply === "function" ? reply(req) : reply;
      if (r instanceof Error) throw r;
      return { text: r, usage, latencyMs: 5 };
    },
  };
  return m;
}
export const answerJson = (text: string, chunkId: string, quote: string) => JSON.stringify({ status: "answered", parts: [{ text, citations: [{ chunk_id: chunkId, quote }] }] });
export const refusalJson = JSON.stringify({ status: "not_in_documents", parts: [] });
export { ModelGone, QuotaExceeded };

// The 14 PDFs are read through the static-assets binding (the Worker's runtime has no disk) and indexed once per test file;
// the pages and chunks are written to the local D1 on every call, because each test starts from its own database state.
let indexed: ReturnType<typeof ingestFolder> | undefined;
const embedder = createEmbedder({ EMBED_PROVIDER: "fake" });
const store = createInMemoryVectorStore();
export async function makeDeps(over: Partial<Deps> = {}): Promise<Deps> {
  indexed ??= ingestFolder("public/docs", { embedder, store, source: assetsFolderSource((env as unknown as { ASSETS: Fetcher }).ASSETS) });
  const { pages, chunks } = await indexed;
  await d1PageStore(env.DB).save(pages, chunks);
  return { chat: scriptedChat("fake:main", refusalJson), embedder, reranker: createReranker({ RERANK_PROVIDER: "passthrough" }), store, now: () => new Date("2026-12-14T19:00:00Z"), ...over };
}

export const appEnv = (over: Partial<AppEnv> = {}): AppEnv => ({
  DB: env.DB, HARNESS_KEY, VISITOR_SECRET: "test-secret", DEMO_DAILY_NEURON_CAP: "1500", HARNESS_DAILY_NEURON_CAP: "3000", VISITOR_DAILY_QUESTIONS: "5",
  DAILY_CHECK_RESERVE_NEURONS: "150", ACCOUNT_POOL_NEURONS: "10000", POOL_RESERVE_NEURONS: "500", OTHER_DEMOS_NEURON_CEILING: "1500", POOL_METER: "declared", ...over,
});

export type CallOpts = { body?: unknown; ip?: string; ua?: string; harness?: boolean; env?: Partial<AppEnv> };
export async function call(deps: Deps, method: string, path: string, opts: CallOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": opts.ip ?? "203.0.113.7", "user-agent": opts.ua ?? "TestBrowser/1" };
  if (opts.harness) headers.authorization = `Bearer ${HARNESS_KEY}`;
  const req = new Request(`https://demo.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  return createApp(deps).fetch(req, appEnv(opts.env));
}
export const ask = (deps: Deps, question: string, opts: CallOpts & { session?: string } = {}) =>
  call(deps, "POST", "/api/ask", { ...opts, body: { question, session_id: opts.session ?? "session-a", live: true } });

export async function resetDb(): Promise<void> {
  for (const t of ["answer_log", "daily_counters", "visitor_days", "hand_offs", "service_state"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
}
/** Turns "not built yet" into the failure the status script counts as the right reason. */
export function expectBuilt(res: Response): void {
  if (res.status === 501) throw new NotBuilt(`${res.url} answered 501 not_built`);
}
