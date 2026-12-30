// Builds the model parts from environment values (SPEC section 8). One place, so a misnamed setting is caught by a test, not by a deploy.
import { createChatModel, createEmbedder, createReranker, type AdapterEnv } from "./adapters/index.ts";
import type { ChatModel, Embedder, Reranker } from "./ports/model.ts";

export function modelPartsFromEnv(env: AdapterEnv): { chat: ChatModel; standbyChat?: ChatModel; embedder: Embedder; reranker: Reranker } {
  const standby = env.CHAT_STANDBY_MODEL, own = env.CHAT_STANDBY_PROVIDER || env.CHAT_STANDBY_BASE_URL;
  if (standby && env.CHAT_STANDBY_PROVIDER === "openai-compatible" && !env.CHAT_STANDBY_BASE_URL) throw new Error("CHAT_STANDBY_BASE_URL is missing: a backup model on another service needs that service's /v1 address");
  if (standby && env.CHAT_STANDBY_API_KEY && !own) throw new Error("CHAT_STANDBY_PROVIDER is missing: say which service the backup model's key is for");
  // A backup on another service uses only its own address and key, so the main model's key never goes to another company (review finding 5).
  const elsewhere = own ? { CHAT_PROVIDER: env.CHAT_STANDBY_PROVIDER || "openai-compatible", /* only that connection takes an address */ CHAT_BASE_URL: env.CHAT_STANDBY_BASE_URL, CHAT_API_KEY: env.CHAT_STANDBY_API_KEY, CHAT_REASONING_EFFORT: env.CHAT_STANDBY_REASONING_EFFORT } : {};
  return {
    chat: createChatModel(env),
    standbyChat: typeof standby === "string" && standby !== "" ? createChatModel({ ...env, ...elsewhere, CHAT_MODEL: standby }) : undefined,
    embedder: createEmbedder(env),
    reranker: createReranker(env),
  };
}
