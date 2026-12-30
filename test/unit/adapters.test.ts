import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createChatModel, createEmbedder, createInMemoryVectorStore, createPoolMeter, createReranker, type AdapterEnv } from "../../src/adapters/index.ts";
import { ModelGone, QuotaExceeded, Timeout } from "../../src/errors.ts";
import type { ChatModel } from "../../src/ports/model.ts";

// SPEC section 8: one contract every adapter must pass. A failure here names the adapter.
const request = { system: "Answer in JSON.", messages: [{ role: "user" as const, content: "How long is the labour warranty?" }], maxOutputTokens: 300 };

function chatContract(name: string, make: () => ChatModel) {
  describe(`chat contract: ${name}`, () => {
    it("returns text, whole-number token usage and a latency", async () => {
      const r = await make().chat(request);
      expect(typeof r.text).toBe("string");
      expect(Number.isInteger(r.usage.inputTokens) && r.usage.inputTokens >= 0).toBe(true);
      expect(Number.isInteger(r.usage.outputTokens) && r.usage.outputTokens >= 0).toBe(true);
      expect(r.latencyMs).toBeGreaterThanOrEqual(0);
    });
    it("has a provider-prefixed id", () => expect(make().id).toMatch(/^[a-z-]+:.+/));
  });
}

let mock: Server;
let mockUrl = "";
let mode: "ok" | "gone" | "quota" | "hang" = "ok";
beforeAll(async () => {
  mock = createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      if (mode === "gone") { res.statusCode = 410; return res.end(JSON.stringify({ errors: [{ code: 5028, message: "model deprecated" }] })); }
      if (mode === "quota") { res.statusCode = 429; return res.end(JSON.stringify({ error: { message: "4006: you have used up your daily free allocation of 10,000 neurons" } })); }
      if (mode === "hang") return; // never answers
      res.setHeader("content-type", "application/json");
      if (req.url?.endsWith("/embeddings")) return res.end(JSON.stringify({ data: JSON.parse(b).input.map(() => ({ embedding: [0.1, 0.2, 0.3] })), usage: { prompt_tokens: 7 } }));
      res.end(JSON.stringify({ choices: [{ message: { content: "{\"status\":\"not_in_documents\",\"parts\":[]}" } }], usage: { prompt_tokens: 120, completion_tokens: 14 } }));
    });
  });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
  mockUrl = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1`;
});
afterAll(() => { mock.close(); });

const fakeAi = (behaviour: "ok" | "gone" | "quota") => ({
  run: async (model: string, input: Record<string, unknown>) => {
    if (behaviour === "gone") throw Object.assign(new Error("5028: This model has been deprecated"), { status: 410 });
    if (behaviour === "quota") throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
    if (model.includes("bge-m3")) return { shape: [(input.text as string[]).length, 4], data: (input.text as string[]).map(() => [0.1, 0.2, 0.3, 0.4]), usage: { prompt_tokens: 9 } };
    if (model.includes("reranker")) return { response: (input.contexts as { text: string }[]).map((_, i) => ({ id: i, score: 1 - i * 0.1 })) };
    return { response: "{\"status\":\"not_in_documents\",\"parts\":[]}", usage: { prompt_tokens: 120, completion_tokens: 14, total_tokens: 134 } };
  },
});

const base = (o: AdapterEnv = {}): AdapterEnv => ({ CHAT_MODEL: "test-model", CHAT_BASE_URL: mockUrl, CHAT_API_KEY: "test", ...o });
const anthropicFetch = async () => new Response(readFileSync("test/fixtures/anthropic-messages.json", "utf8"), { headers: { "content-type": "application/json" } });

chatContract("fake", () => createChatModel(base({ CHAT_PROVIDER: "fake" })));
chatContract("workers-ai (fake binding)", () => createChatModel(base({ CHAT_PROVIDER: "workers-ai", CHAT_MODEL: "@cf/google/gemma-4-26b-a4b-it", AI: fakeAi("ok") })));
chatContract("openai-compatible (local mock server)", () => createChatModel(base({ CHAT_PROVIDER: "openai-compatible" })));
chatContract("anthropic (recorded response)", () => createChatModel(base({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "claude-sonnet-5-5", fetcher: anthropicFetch as typeof fetch })));

describe("typed errors", () => {
  it("a 410 / 5028 from Workers AI is ModelGone", async () => {
    await expect(createChatModel(base({ CHAT_PROVIDER: "workers-ai", AI: fakeAi("gone") })).chat(request)).rejects.toBeInstanceOf(ModelGone);
  });
  it("the daily free allocation message is QuotaExceeded", async () => {
    await expect(createChatModel(base({ CHAT_PROVIDER: "workers-ai", AI: fakeAi("quota") })).chat(request)).rejects.toBeInstanceOf(QuotaExceeded);
  });
  it("HTTP 410 from an openai-compatible server is ModelGone, 429 with the allocation message is QuotaExceeded", async () => {
    mode = "gone"; await expect(createChatModel(base({ CHAT_PROVIDER: "openai-compatible" })).chat(request)).rejects.toBeInstanceOf(ModelGone);
    mode = "quota"; await expect(createChatModel(base({ CHAT_PROVIDER: "openai-compatible" })).chat(request)).rejects.toBeInstanceOf(QuotaExceeded);
    mode = "ok";
  });
  it("a call that never answers is Timeout", async () => {
    mode = "hang";
    await expect(createChatModel(base({ CHAT_PROVIDER: "openai-compatible", CHAT_TIMEOUT_MS: "200" })).chat(request)).rejects.toBeInstanceOf(Timeout);
    mode = "ok";
  });
});

describe("per-model request settings on Workers AI (measured 2026-12-17: glm-4.7-flash spent its whole output budget on reasoning and returned null content)", () => {
  const seen = (model: string) => {
    let input: Record<string, unknown> = {};
    const ai = { run: async (_m: string, i: Record<string, unknown>) => { input = i; return { response: "{\"status\":\"not_in_documents\",\"parts\":[]}", usage: { prompt_tokens: 1, completion_tokens: 1 } }; } };
    return createChatModel(base({ CHAT_PROVIDER: "workers-ai", CHAT_MODEL: model, AI: ai })).chat(request).then(() => input);
  };
  it("glm-4.7-flash is asked not to think (chat_template_kwargs.enable_thinking false)", async () => {
    expect((await seen("@cf/zai-org/glm-4.7-flash")).chat_template_kwargs).toEqual({ enable_thinking: false });
  });
  it("gemma-4 is asked not to think either (measured 2026-12-17: it returned empty content with its reasoning in reasoning or reasoning_content on 20 of 40 dev questions)", async () => {
    expect((await seen("@cf/google/gemma-4-26b-a4b-it")).chat_template_kwargs).toEqual({ enable_thinking: false });
  });
  it("other models get no thinking setting (their input schemas do not list it)", async () => {
    expect((await seen("@cf/ibm-granite/granite-4.0-h-micro")).chat_template_kwargs).toBeUndefined();
    expect((await seen("@cf/openai/gpt-oss-20b")).chat_template_kwargs).toBeUndefined();
  });
});

describe("selection by configuration (a client swaps the model without a code change)", () => {
  it("builds the adapter named by CHAT_PROVIDER and CHAT_MODEL", () => {
    expect(createChatModel(base({ CHAT_PROVIDER: "openai-compatible", CHAT_MODEL: "gpt-x" })).id).toBe("openai-compatible:gpt-x");
    expect(createChatModel(base({ CHAT_PROVIDER: "workers-ai", CHAT_MODEL: "@cf/ibm-granite/granite-4.0-h-micro", AI: fakeAi("ok") })).id).toBe("workers-ai:@cf/ibm-granite/granite-4.0-h-micro");
  });
  it("refuses an unknown provider and a missing key instead of guessing", () => {
    expect(() => createChatModel(base({ CHAT_PROVIDER: "nope" }))).toThrow(/provider/i);
    expect(() => createChatModel({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "claude-sonnet-5-5" })).toThrow(/key/i);
  });
});

// 2026-12-30: a local Gemma through Ollama spent all 4,000 tokens thinking and answered nothing until it was told not to.
it("CHAT_REASONING_EFFORT reaches an openai-compatible server as reasoning_effort, and nothing is sent when it is not set", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })); }) as typeof fetch;
  const env = { CHAT_PROVIDER: "openai-compatible", CHAT_MODEL: "m", CHAT_BASE_URL: "http://local.example/v1", fetcher };
  await createChatModel(env).chat(request);
  await createChatModel({ ...env, CHAT_REASONING_EFFORT: "none" }).chat(request);
  expect(bodies.map((b) => b.reasoning_effort)).toEqual([undefined, "none"]);
});

// Review finding 5: with Claude for answers and another company's search model, the Claude key went to that company.
describe("the answer model's key never leaves for another company's server", () => {
  it("the search model has its own address and key, and says so when its address is missing", async () => {
    const sent: { url: string; auth: string | null }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => { sent.push({ url, auth: new Headers(init.headers).get("authorization") }); return new Response(JSON.stringify({ data: [{ embedding: [1, 2] }] })); }) as typeof fetch;
    const env = { CHAT_PROVIDER: "anthropic", CHAT_API_KEY: "the-claude-key", CHAT_BASE_URL: "https://answers.example/v1", EMBED_PROVIDER: "openai-compatible", EMBED_MODEL: "m", fetcher };
    expect(() => createEmbedder(env)).toThrow(/EMBED_BASE_URL/);
    await createEmbedder({ ...env, EMBED_BASE_URL: "https://search.example/v1" }).embed(["x"]);
    await createEmbedder({ ...env, EMBED_BASE_URL: "https://search.example/v1", EMBED_API_KEY: "the-search-key" }).embed(["x"]);
    expect(sent).toEqual([{ url: "https://search.example/v1/embeddings", auth: null }, { url: "https://search.example/v1/embeddings", auth: "Bearer the-search-key" }]);
  });
});

describe("embedder and re-ranker contract", () => {
  it("embeds one vector per text, each of the stated dimension, and reports usage", async () => {
    for (const e of [createEmbedder(base({ EMBED_PROVIDER: "fake" })), createEmbedder(base({ EMBED_PROVIDER: "workers-ai", EMBED_MODEL: "@cf/baai/bge-m3", AI: fakeAi("ok") }))]) {
      const r = await e.embed(["one", "two", "three"]);
      expect(r.vectors).toHaveLength(3);
      for (const v of r.vectors) expect(v).toHaveLength(e.dimensions);
      expect(r.usage.inputTokens).toBeGreaterThanOrEqual(0);
    }
  });
  it("the fake embedder is deterministic and puts similar text closer than unrelated text", async () => {
    const e = createEmbedder(base({ EMBED_PROVIDER: "fake" }));
    const [a, b, c] = (await e.embed(["labour warranty twelve months", "warranty on labour is twelve months", "staff leave entitlement"])).vectors as [number[], number[], number[]];
    const cos = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i]!, 0) / (Math.hypot(...x) * Math.hypot(...y));
    expect(cos(a, b)).toBeGreaterThan(cos(a, c));
    expect((await e.embed(["labour warranty twelve months"])).vectors[0]).toEqual(a);
  });
  it("the re-ranker returns at most topK ids from the input, best first", async () => {
    for (const r of [createReranker(base({ RERANK_PROVIDER: "passthrough" })), createReranker(base({ RERANK_PROVIDER: "workers-ai", AI: fakeAi("ok") }))]) {
      const out = await r.rerank("q", [{ id: "a", text: "x" }, { id: "b", text: "y" }, { id: "c", text: "z" }], 2);
      expect(out).toHaveLength(2);
      expect(out.every((o) => ["a", "b", "c"].includes(o.id))).toBe(true);
      expect(out[0]!.score).toBeGreaterThanOrEqual(out[1]!.score);
    }
  });
  it("the passthrough re-ranker keeps the fused order", async () => {
    const out = await createReranker(base({ RERANK_PROVIDER: "passthrough" })).rerank("q", [{ id: "a", text: "" }, { id: "b", text: "" }, { id: "c", text: "" }], 3);
    expect(out.map((o) => o.id)).toEqual(["a", "b", "c"]);
  });
});

describe("vector store contract (in-memory)", () => {
  it("returns the nearest vector first and respects topK", async () => {
    const s = createInMemoryVectorStore();
    await s.upsert([{ id: "x", vector: [1, 0], meta: {} }, { id: "y", vector: [0, 1], meta: {} }, { id: "z", vector: [0.9, 0.1], meta: {} }]);
    const r = await s.query([1, 0], 2);
    expect(r.map((m) => m.id)).toEqual(["x", "z"]);
  });
  it("upsert replaces an id instead of duplicating it", async () => {
    const s = createInMemoryVectorStore();
    await s.upsert([{ id: "x", vector: [1, 0], meta: {} }]);
    await s.upsert([{ id: "x", vector: [0, 1], meta: {} }]);
    const r = await s.query([0, 1], 5);
    expect(r).toHaveLength(1);
    expect(r[0]!.id).toBe("x");
  });
});

describe("pool meter (SPEC 9): how much the other demos used today", () => {
  it("declared: counts every other demo at its full ceiling, from config", async () => {
    expect(await createPoolMeter({ POOL_METER: "declared", OTHER_DEMOS_NEURON_CEILING: "4500" }).othersUsedToday("2026-12-14", 700)).toBe(4500);
  });
  it("declared: a missing or non-numeric ceiling is an error that names the value", () => {
    expect(() => createPoolMeter({ POOL_METER: "declared" })).toThrow(/OTHER_DEMOS_NEURON_CEILING/);
    expect(() => createPoolMeter({ POOL_METER: "declared", OTHER_DEMOS_NEURON_CEILING: "many" })).toThrow(/OTHER_DEMOS_NEURON_CEILING/);
  });
  it("analytics: needs the account and an API token, and says so instead of guessing", () => {
    expect(() => createPoolMeter({ POOL_METER: "analytics" })).toThrow(/token/i);
  });
  it("analytics: sums totalNeurons for the UTC day from the GraphQL answer (shape from third-party reports, [UNVERIFIED] against Cloudflare's schema)", async () => {
    let seen = "";
    const gql = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { seen = b; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ data: { viewer: { accounts: [{ aiInferenceAdaptiveGroups: [{ sum: { totalNeurons: 1200.5 } }, { sum: { totalNeurons: 300 } }] }] } } })); }); });
    await new Promise<void>((r) => gql.listen(0, "127.0.0.1", r));
    try {
      const url = `http://127.0.0.1:${(gql.address() as AddressInfo).port}/graphql`;
      const meter = createPoolMeter({ POOL_METER: "analytics", CF_API_TOKEN: "t", CF_ACCOUNT_ID: "a".repeat(32), CF_GRAPHQL_URL: url });
      expect(await meter.othersUsedToday("2026-12-14", 500)).toBeCloseTo(1000.5, 1); // account total 1500.5 minus this demo's own 500
      expect(seen).toContain("2026-12-14");
    } finally { gql.close(); }
  });
  it("analytics fails closed: an 'authz' body with HTTP 200, a GraphQL error or no answer is an error, never zero", async () => {
    for (const body of [{ errors: [{ code: "authz", message: "not authorized for that account" }] }, { data: null, errors: [{ message: "boom" }] }, { data: { viewer: { accounts: [] } } }]) {
      const gql = createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); });
      await new Promise<void>((r) => gql.listen(0, "127.0.0.1", r));
      try {
        const meter = createPoolMeter({ POOL_METER: "analytics", CF_API_TOKEN: "t", CF_ACCOUNT_ID: "a".repeat(32), CF_GRAPHQL_URL: `http://127.0.0.1:${(gql.address() as AddressInfo).port}/graphql` });
        await expect(meter.othersUsedToday("2026-12-14", 0)).rejects.toThrow();
      } finally { gql.close(); }
    }
  });
  it("an unknown meter is an error", () => expect(() => createPoolMeter({ POOL_METER: "magic" })).toThrow(/POOL_METER/));
});

// Choice 7, agreed 2026-12-30 (review finding 5): both paid connections repaired against the providers' documentation, read the same day. No key and no live call.
describe("the Claude and OpenAI connections send what those services accept today", () => {
  const schema = { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false };
  const sent = async (env: AdapterEnv, reply: unknown) => {
    let seen!: { url: string; headers: Headers; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const fetcher = (async (url: string, init: RequestInit) => { seen = { url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) }; return new Response(JSON.stringify(reply)); }) as typeof fetch;
    const out = await createChatModel({ CHAT_MODEL: "m", CHAT_API_KEY: "k", ...env, fetcher }).chat({ ...request, temperature: 0, jsonSchema: schema }).catch((e: unknown) => e as Error);
    return { ...seen, out };
  };
  const claude = (stop_reason: string, text = "{}") => ({ content: [{ type: "thinking", thinking: "" }, { type: "text", text }], stop_reason, usage: { input_tokens: 5, output_tokens: 9 } });
  const openai = (message: object, finish_reason = "stop") => ({ choices: [{ message, finish_reason }], usage: { prompt_tokens: 5, completion_tokens: 9 } });

  it("Claude: the current version, no temperature, the answer's form as a schema, and room to think on top of the answer", async () => {
    const r = await sent({ CHAT_PROVIDER: "anthropic" }, claude("end_turn"));
    expect(r.headers.get("anthropic-version")).toBe("2026-10-21");
    expect(r.body).not.toHaveProperty("temperature");
    expect(r.body.output_config).toEqual({ format: { type: "json_schema", schema } });
    expect(r.body.max_tokens).toBe(4300);
    expect((await sent({ CHAT_PROVIDER: "anthropic", CHAT_THINKING_TOKENS: "1000" }, claude("end_turn"))).body.max_tokens).toBe(1300);
  });
  it("Claude: a reply that was cut off or refused is an unusable reply, with its cost, never half an answer", async () => {
    for (const stop of ["max_tokens", "refusal"]) expect((await sent({ CHAT_PROVIDER: "anthropic" }, claude(stop, "{\"a\":"))).out).toMatchObject({ name: "BadOutput", usage: { inputTokens: 5, outputTokens: 9 } });
  });
  it("OpenAI: the current length setting, no temperature, the strict schema", async () => {
    const r = await sent({ CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: "https://api.openai.com/v1" }, openai({ content: "{}" }));
    expect(r.body).toMatchObject({ max_completion_tokens: 4300, response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } } });
    expect(r.body).not.toHaveProperty("max_tokens");
    expect(r.body).not.toHaveProperty("temperature");
  });
  it("OpenAI: a refusal or a reply cut off at the limit is an unusable reply", async () => {
    const env = { CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: "https://api.openai.com/v1" };
    expect((await sent(env, openai({ content: null, refusal: "no" }))).out).toMatchObject({ name: "BadOutput" });
    expect((await sent(env, openai({ content: "{\"a\"" }, "length"))).out).toMatchObject({ name: "BadOutput", usage: { inputTokens: 5, outputTokens: 9 } });
  });
  it("a local server (Ollama, vLLM) keeps the older length setting, which it honours, and a steady temperature", async () => {
    const r = await sent({ CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: "http://127.0.0.1:11434/v1" }, openai({ content: "{}" }));
    expect(r.body).toMatchObject({ max_tokens: 300, temperature: 0 });
    expect(r.body).not.toHaveProperty("max_completion_tokens");
  });
});
