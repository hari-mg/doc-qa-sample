// Adapters for the model interface and the selection by environment values (SPEC section 8).
// Chat: fake, workers-ai, openai-compatible (Ollama, vLLM, OpenAI), anthropic. Embeddings: fake, workers-ai, openai-compatible.
// Re-ranking: passthrough, workers-ai. Vector store: in-memory and Vectorize. Every provider failure becomes one of the typed errors.
import { BadOutput, Busy, CHAT_TIMEOUT_MS, ModelGone, NoSecondTry, QuotaExceeded, withTimeout } from "../errors.ts";
import type { Usage } from "../errors.ts";
import type { ChatModel, Embedder, Reranker, VectorStore } from "../ports/model.ts";
import type { PoolMeter } from "../caps.ts";

export type AdapterEnv = Record<string, unknown>;
type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

const str = (env: AdapterEnv, name: string): string | undefined => (env[name] === undefined || env[name] === "" ? undefined : String(env[name]));
const need = (env: AdapterEnv, name: string, why: string): string => {
  const v = str(env, name);
  if (v === undefined) throw new Error(`${name} is missing: ${why}`);
  return v;
};
const num = (env: AdapterEnv, name: string, fallback: number): number => {
  const v = str(env, name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} is not a number`);
  return n;
};

/** Maps a provider failure to the typed errors of SPEC section 8. 410 or code 5028: the model is switched off; the daily allocation: the account is out of Neurons. */
function classify(status: number | undefined, message: string): Error {
  if (status === 410 || /\b5028\b|model has been (deprecated|decommissioned)/i.test(message)) return new ModelGone(message);
  if (/\b4006\b|daily free allocation/i.test(message)) return new QuotaExceeded(message);
  return new Error(message);
}

/** The day after "You will regain access on 2027-01-01 at 00:00 UTC", when it is still to come. */
function accessAgain(message: string): string | undefined {
  const m = /regain access on (\d{4}-\d{2}-\d{2})(?:(?: at |T| )(\d{2}:\d{2}))?/i.exec(message), at = m ? Date.parse(`${m[1]}T${m[2] ?? "00:00"}:00Z`) : NaN;
  return at > Date.now() ? new Date(at).toISOString() : undefined;
}
/**
 * What a failed Claude call means (the API's own pages on errors, rate limits and spend limits, read 2026-12-30). A limit you set yourself answers 400, the account's own monthly cap 429
 * without a time to wait, no credit 400, a billing problem 402: in all four the money is gone and asking again is no use.
 */
function claudeFailure(res: Response, body: string): Error {
  let type = "", message = body, code = "";
  try { const e = JSON.parse(body).error; type = String(e.type); message = String(e.message); code = String(e.details?.error_code ?? ""); } catch { /* not JSON: a gateway's own page */ }
  const said = `Claude answered HTTP ${res.status} ${type}: ${message.slice(0, 200)}`;
  if (res.status === 402 || code === "enforced_spend_limit_reached" || /reached your (?:specified )?(?:workspace )?API usage limits|credit balance is too low/i.test(message)) return new QuotaExceeded(said, { paid: true, backAt: accessAgain(message) });
  if (res.headers.get("x-should-retry") === "false" || (res.status >= 400 && res.status < 500 && ![408, 409, 429].includes(res.status))) return new NoSecondTry(said);
  return res.status === 429 || res.status === 529 ? new Busy(said) : new Error(said);
}

/** Current Claude and OpenAI models may think before they answer, and that counts against the reply's length limit: this much is added so the answer itself is not cut off. */
const THINKING_TOKENS = 4_000;
/** The answer's form, in the shape OpenAI and the servers that copy it take. */
const openaiFormat = (schema: object) => ({ type: "json_schema", json_schema: { name: "answer", strict: true, schema } });

const whole = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

// ---------------------------------------------------------------- chat

export function createChatModel(env: AdapterEnv): ChatModel {
  const provider = str(env, "CHAT_PROVIDER") ?? "fake";
  const model = str(env, "CHAT_MODEL") ?? "main";
  const timeoutMs = num(env, "CHAT_TIMEOUT_MS", CHAT_TIMEOUT_MS);
  const fetcher = (env.fetcher as typeof fetch | undefined) ?? fetch;
  type Req = Parameters<ChatModel["chat"]>[0];
  const timed = async (run: (signal: AbortSignal) => Promise<{ text: string; usage: Usage }>, caller?: AbortSignal): Promise<{ text: string; usage: Usage; latencyMs: number }> => {
    const t0 = Date.now(), stop = new AbortController();
    caller?.addEventListener("abort", () => stop.abort());
    // A call nobody waits for any more is stopped where the service can be told.
    const r = await withTimeout(run(stop.signal), timeoutMs, provider).finally(() => stop.abort());
    // An empty reply is billed but unusable: BadOutput carries the usage so the cap still counts it (SPEC 9).
    if (r.text.trim() === "") throw new BadOutput("the model returned an empty reply", r.usage);
    return { text: r.text, usage: r.usage, latencyMs: Date.now() - t0 };
  };

  switch (provider) {
    case "fake":
      return { id: `fake:${model}`, chat: (req) => timed(async () => ({ text: JSON.stringify({ status: "not_in_documents", parts: [] }), usage: { inputTokens: Math.ceil((req.system.length + req.messages.map((m) => m.content).join("").length) / 4), outputTokens: 12 } })) };

    case "workers-ai": {
      const ai = env.AI as AiBinding | undefined;
      if (!ai) throw new Error("AI binding is missing: the workers-ai provider needs the Workers AI binding");
      return {
        id: `workers-ai:${model}`,
        chat: (req: Req) => timed(async () => {
          const input: Record<string, unknown> = { messages: [{ role: "system", content: req.system }, ...req.messages], max_tokens: req.maxOutputTokens, temperature: req.temperature ?? 0 };
          if (req.jsonSchema) input.response_format = { type: "json_schema", json_schema: req.jsonSchema }; // [UNVERIFIED] per model; first-day check
          // glm-4.7-flash and gemma-4 reason by default and spend the whole output budget on it (content null); Cloudflare's input schema offers chat_template_kwargs.enable_thinking. Other models take no such setting.
          if (model.includes("glm-4.7") || model.includes("gemma-4")) input.chat_template_kwargs = { enable_thinking: false };
          let out: any; // eslint-disable-line @typescript-eslint/no-explicit-any
          try { out = await ai.run(model, input); } catch (e) { throw classify((e as { status?: number }).status, e instanceof Error ? e.message : String(e)); }
          // Text is `response` on most models and `choices[0].message.content` on OpenAI-shaped ones [UNVERIFIED which gemma-4 returns].
          const raw = out?.response ?? out?.choices?.[0]?.message?.content ?? "";
          const text = typeof raw === "string" ? raw : JSON.stringify(raw);
          const u = out?.usage ?? {}, usage = { inputTokens: whole(u.prompt_tokens), outputTokens: whole(u.completion_tokens) };
          // gemma-4 and glm-4.7 say "length" (measured 2026-12-30); a model that gives no reason was cut off when it used the whole limit. An empty reply is reported as empty, below.
          const ended = out?.choices?.[0]?.finish_reason;
          if (text.trim() !== "" && (ended ? ended === "length" : usage.outputTokens >= req.maxOutputTokens)) throw new BadOutput("the reply was cut off at its length limit", usage);
          return { text, usage };
        }),
      };
    }

    case "openai-compatible": {
      const base = need(env, "CHAT_BASE_URL", "the openai-compatible provider needs the server's /v1 address");
      const key = str(env, "CHAT_API_KEY"), effort = str(env, "CHAT_REASONING_EFFORT");
      // OpenAI itself replaced max_tokens and takes no temperature on its thinking models; Ollama ignores the new name without a word (both checked 2026-12-30).
      const openai = new URL(base).hostname.endsWith("openai.com"), thinking = num(env, "CHAT_THINKING_TOKENS", THINKING_TOKENS);
      return {
        id: `openai-compatible:${model}`,
        chat: (req: Req) => timed(async () => {
          const body: Record<string, unknown> = { model, messages: [{ role: "system", content: req.system }, ...req.messages], ...(openai ? { max_completion_tokens: req.maxOutputTokens + thinking } : { max_tokens: req.maxOutputTokens, temperature: req.temperature ?? 0 }) };
          if (req.jsonSchema) body.response_format = openaiFormat(req.jsonSchema);
          // A model that thinks first can spend the whole length limit on it and answer nothing: "none" turns that off (Ollama takes it too).
          if (effort) body.reasoning_effort = effort;
          const res = await fetcher(`${base}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
          const text = await res.text();
          if (!res.ok) throw classify(res.status, text.slice(0, 300));
          const j = JSON.parse(text);
          const { message, finish_reason } = j.choices?.[0] ?? {}, usage = { inputTokens: whole(j.usage?.prompt_tokens), outputTokens: whole(j.usage?.completion_tokens) };
          if (message?.refusal || finish_reason === "length") throw new BadOutput(message?.refusal ? "the model refused" : "the reply was cut off at its length limit", usage);
          return { text: String(message?.content ?? ""), usage };
        }),
      };
    }

    case "anthropic": {
      const key = need(env, "CHAT_API_KEY", "the anthropic provider needs an API key").trim(), thinking = num(env, "CHAT_THINKING_TOKENS", THINKING_TOKENS), effort = str(env, "CHAT_REASONING_EFFORT");
      /** An error's words can end in a log: the key never does, whoever wrote them. */
      const keyless = (t: string) => (key ? t.replaceAll(key, "[key]") : t);
      return {
        id: `anthropic:${model}`,
        chat: (req: Req) => timed(async (signal) => {
          const output = { ...(effort ? { effort } : {}), ...(req.jsonSchema ? { format: { type: "json_schema", schema: req.jsonSchema } } : {}) };
          let res: Response, text: string;
          try {
            res = await fetcher("https://api.anthropic.com/v1/messages", {
              method: "POST",
              headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21" },
              body: JSON.stringify({ model, max_tokens: req.maxOutputTokens + thinking, system: req.system, messages: req.messages, ...(Object.keys(output).length > 0 ? { output_config: output } : {}) }),
              signal, redirect: "manual", // a redirect would carry the key to another address
            });
            text = await res.text();
          } catch (e) { throw new Error(`Claude could not be reached: ${keyless(e instanceof Error ? e.message : String(e))}`); }
          if (!res.ok) throw claudeFailure(res, keyless(text));
          const j = JSON.parse(text);
          const out = (j.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
          const usage = { inputTokens: whole(j.usage?.input_tokens), outputTokens: whole(j.usage?.output_tokens) };
          if (j.stop_reason === "refusal") throw new NoSecondTry("the model refused", { refused: true, usage }); // it is billed, and the same question is refused again
          if (j.stop_reason !== "end_turn") throw new BadOutput(`the reply stopped early (${j.stop_reason})`, usage); // cut off, or not in the form asked for: worth one more try
          return { text: out, usage };
        }, req.signal),
      };
    }

    default:
      throw new Error(`unknown CHAT_PROVIDER "${provider}": use fake, workers-ai, openai-compatible or anthropic`);
  }
}

// ---------------------------------------------------------------- embeddings

/** A deterministic bag-of-words embedder for tests: each word is hashed into one of `dimensions` slots, then the vector is normalised. */
function fakeVector(text: string, dimensions: number): number[] {
  const v = new Array<number>(dimensions).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 2166136261;
    for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619) >>> 0;
    v[h % dimensions]! += 1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

export function createEmbedder(env: AdapterEnv): Embedder {
  const provider = str(env, "EMBED_PROVIDER") ?? "fake";
  const model = str(env, "EMBED_MODEL") ?? "@cf/baai/bge-m3";
  const fetcher = (env.fetcher as typeof fetch | undefined) ?? fetch;
  switch (provider) {
    case "fake": {
      const dimensions = num(env, "EMBED_DIMENSIONS", 256);
      return { id: `fake:hash-${dimensions}`, dimensions, embed: async (texts) => ({ vectors: texts.map((t) => fakeVector(t, dimensions)), usage: { inputTokens: texts.reduce((s, t) => s + Math.ceil(t.length / 4), 0) } }) };
    }
    case "workers-ai": {
      const ai = env.AI as AiBinding | undefined;
      if (!ai) throw new Error("AI binding is missing: the workers-ai embedder needs the Workers AI binding");
      let seen = num(env, "EMBED_DIMENSIONS", 1024); // bge-m3's size [UNVERIFIED]; replaced by the size the first reply reports
      return {
        id: `workers-ai:${model}`,
        get dimensions() { return seen; },
        embed: async (texts) => {
          let out: any; // eslint-disable-line @typescript-eslint/no-explicit-any
          try { out = await ai.run(model, { text: texts }); } catch (e) { throw classify((e as { status?: number }).status, e instanceof Error ? e.message : String(e)); }
          const vectors = out?.data as number[][] | undefined;
          if (!Array.isArray(vectors) || vectors.length !== texts.length) throw new BadOutput("the embedding reply has the wrong shape");
          if (vectors[0]) seen = vectors[0].length;
          return { vectors, usage: { inputTokens: whole(out?.usage?.prompt_tokens ?? texts.reduce((s, t) => s + Math.ceil(t.length / 4), 0)) } };
        },
      };
    }
    case "openai-compatible": {
      // Its own address and key, never the answer model's: with Claude for answers and another company for search, sharing them sent the Claude key to that company (review finding 5).
      const base = need(env, "EMBED_BASE_URL", "the openai-compatible embedder needs its own server's /v1 address");
      const key = str(env, "EMBED_API_KEY");
      let seen = num(env, "EMBED_DIMENSIONS", 1024);
      return {
        id: `openai-compatible:${model}`,
        get dimensions() { return seen; },
        embed: async (texts) => {
          const res = await fetcher(`${base}/embeddings`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ model, input: texts }) });
          const text = await res.text();
          if (!res.ok) throw classify(res.status, text.slice(0, 300));
          const j = JSON.parse(text);
          const vectors = (j.data ?? []).map((d: { embedding: number[] }) => d.embedding);
          if (vectors.length !== texts.length) throw new BadOutput("the embedding reply has the wrong shape");
          if (vectors[0]) seen = vectors[0].length;
          return { vectors, usage: { inputTokens: whole(j.usage?.prompt_tokens) } };
        },
      };
    }
    default:
      throw new Error(`unknown EMBED_PROVIDER "${provider}": use fake, workers-ai or openai-compatible`);
  }
}

// ---------------------------------------------------------------- re-ranking

export function createReranker(env: AdapterEnv): Reranker {
  const provider = str(env, "RERANK_PROVIDER") ?? "passthrough";
  switch (provider) {
    case "passthrough":
      return { id: "passthrough", rerank: async (_q, passages, topK) => passages.slice(0, topK).map((p, i) => ({ id: p.id, score: 1 - i / (passages.length + 1) })) };
    case "workers-ai": {
      const ai = env.AI as AiBinding | undefined;
      if (!ai) throw new Error("AI binding is missing: the workers-ai re-ranker needs the Workers AI binding");
      const model = str(env, "RERANK_MODEL") ?? "@cf/baai/bge-reranker-base";
      return {
        id: `workers-ai:${model}`,
        rerank: async (query, passages, topK) => {
          let out: any; // eslint-disable-line @typescript-eslint/no-explicit-any
          try { out = await ai.run(model, { query, contexts: passages.map((p) => ({ text: p.text })), top_k: topK }); } catch (e) { throw classify((e as { status?: number }).status, e instanceof Error ? e.message : String(e)); }
          const rows = out?.response as { id: number; score: number }[] | undefined; // `id` is the index into `contexts` [UNVERIFIED on the live model]
          if (!Array.isArray(rows)) throw new BadOutput("the re-ranker reply has the wrong shape");
          return rows.filter((r) => passages[r.id]).map((r) => ({ id: passages[r.id]!.id, score: r.score })).sort((a, b) => b.score - a.score).slice(0, topK);
        },
      };
    }
    default:
      throw new Error(`unknown RERANK_PROVIDER "${provider}": use passthrough or workers-ai`);
  }
}

// ---------------------------------------------------------------- vector stores

export function createInMemoryVectorStore(): VectorStore {
  const items = new Map<string, number[]>();
  const cosine = (a: number[], b: number[]) => {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i]! * (b[i] ?? 0); na += a[i]! ** 2; nb += (b[i] ?? 0) ** 2; }
    return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
  };
  return {
    upsert: async (list) => { for (const it of list) items.set(it.id, it.vector); },
    remove: async (ids) => { for (const id of ids) items.delete(id); },
    query: async (vector, topK) => [...items].map(([id, v]) => ({ id, score: cosine(vector, v) })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, topK),
  };
}

type VectorizeIndex = { deleteByIds(ids: string[]): Promise<unknown>; upsert(v: { id: string; values: number[]; metadata?: Record<string, string | number> }[]): Promise<unknown>; query(v: number[], o: { topK: number }): Promise<{ matches: { id: string; score: number }[] }> };
/** The live store: Cloudflare Vectorize through its binding [UNVERIFIED until the first deploy; the account does not exist yet]. */
export function createVectorizeStore(index: VectorizeIndex): VectorStore {
  return {
    upsert: async (list) => { for (let i = 0; i < list.length; i += 500) await index.upsert(list.slice(i, i + 500).map((x) => ({ id: x.id, values: x.vector, metadata: x.meta }))); },
    remove: async (ids) => { for (let i = 0; i < ids.length; i += 100) await index.deleteByIds(ids.slice(i, i + 100)); },
    query: async (vector, topK) => (await index.query(vector, { topK })).matches.map((m) => ({ id: m.id, score: m.score })),
  };
}

// ---------------------------------------------------------------- shared Neuron pool

/** POOL_METER=declared (counts the other demos at OTHER_DEMOS_NEURON_CEILING) or analytics (needs the account and CF_API_TOKEN; first deploy). */
export function createPoolMeter(env: AdapterEnv): PoolMeter {
  const meter = str(env, "POOL_METER") ?? "declared";
  if (meter === "declared") {
    const raw = env.OTHER_DEMOS_NEURON_CEILING;
    const ceiling = Number(raw);
    if (raw === undefined || raw === "" || !Number.isFinite(ceiling) || ceiling < 0) throw new Error("OTHER_DEMOS_NEURON_CEILING is missing or not a number (it is config, SPEC 9)");
    return { othersUsedToday: async () => ceiling };
  }
  if (meter === "analytics") {
    const token = need(env, "CF_API_TOKEN", "the analytics meter needs an API token with Account Analytics read");
    const account = need(env, "CF_ACCOUNT_ID", "the analytics meter needs the account ID");
    const url = str(env, "CF_GRAPHQL_URL") ?? "https://api.cloudflare.com/client/v4/graphql";
    const fetcher = (env.fetcher as typeof fetch | undefined) ?? fetch;
    return {
      othersUsedToday: async (day, ownUsedToday) => {
        const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString();
        // Dataset and field names come from third-party reports, not Cloudflare's docs [UNVERIFIED]; check against the schema at first deploy.
        const query = "query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){aiInferenceAdaptiveGroups(limit:10000,filter:{datetime_geq:$s,datetime_lt:$e}){sum{totalNeurons}}}}}";
        const res = await fetcher(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables: { a: account, s: `${day}T00:00:00Z`, e: next } }) });
        if (!res.ok) throw new Error(`analytics answered HTTP ${res.status}`);
        const j = (await res.json()) as { data?: { viewer?: { accounts?: { aiInferenceAdaptiveGroups?: { sum?: { totalNeurons?: number } }[] }[] } } | null; errors?: unknown[] };
        // Fail closed: an error body (Cloudflare can answer HTTP 200 with an authz error) is an error, never zero.
        if (j.errors?.length) throw new Error(`analytics returned errors: ${JSON.stringify(j.errors).slice(0, 200)}`);
        const groups = j.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups;
        if (!Array.isArray(groups)) throw new Error("analytics returned no data for the account");
        const total = groups.reduce((s, g) => s + (g.sum?.totalNeurons ?? 0), 0);
        return Math.max(0, total - ownUsedToday);
      },
    };
  }
  throw new Error(`unknown POOL_METER "${meter}": use declared or analytics`);
}
