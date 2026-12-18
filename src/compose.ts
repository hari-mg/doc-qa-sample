// Builds the model parts from environment values (SPEC section 8). One place, so a misnamed setting is caught by a test, not by a deploy.
import { createChatModel, createEmbedder, createReranker, type AdapterEnv } from "./adapters/index.ts";
import type { ChatModel, Embedder, Reranker } from "./ports/model.ts";

export function modelPartsFromEnv(env: AdapterEnv): { chat: ChatModel; standbyChat?: ChatModel; embedder: Embedder; reranker: Reranker } {
  const standby = env.CHAT_STANDBY_MODEL;
  return {
    chat: createChatModel(env),
    standbyChat: typeof standby === "string" && standby !== "" ? createChatModel({ ...env, CHAT_MODEL: standby }) : undefined,
    embedder: createEmbedder(env),
    reranker: createReranker(env),
  };
}
