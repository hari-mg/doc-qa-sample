// The model interface: chat, embeddings, re-ranking, and a separate vector-store port.
// Every model call in this sample goes through these types, so a client's own model or key is a config change.
export interface ChatModel {
  readonly id: string; // "workers-ai:@cf/google/gemma-4-26b-a4b-it"
  chat(req: {
    system: string;
    messages: { role: "user" | "assistant"; content: string }[];
    maxOutputTokens: number;
    temperature?: number;
    jsonSchema?: object; // asked for; never trusted: the caller validates
    signal?: AbortSignal; // the caller stopped waiting: a paid call should not run on
    onText?: (piece: string) => void; // hears the reply while it is written, where the service can do that; the whole text is returned either way
  }): Promise<{ text: string; usage: { inputTokens: number; outputTokens: number }; latencyMs: number }>;
}
export interface Embedder {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<{ vectors: number[][]; usage: { inputTokens: number } }>;
}
export interface Reranker {
  readonly id: string;
  rerank(query: string, passages: { id: string; text: string }[], topK: number): Promise<{ id: string; score: number }[]>;
}
export interface VectorStore {
  upsert(items: { id: string; vector: number[]; meta: Record<string, string | number> }[]): Promise<void>;
  remove(ids: string[]): Promise<void>;
  query(vector: number[], topK: number): Promise<{ id: string; score: number }[]>;
}
