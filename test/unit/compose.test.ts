import { describe, expect, it } from "vitest";
import { modelPartsFromEnv } from "../../src/compose.ts";

// The settings have fixed names; a misnamed one must fail a test, not a deploy (batch 2's audit: CHAT_STANDBY_MODEL was read under another name).
describe("model parts from environment values", () => {
  it("builds the standby model from CHAT_STANDBY_MODEL, with the same provider", () => {
    const parts = modelPartsFromEnv({ CHAT_PROVIDER: "fake", CHAT_MODEL: "main", CHAT_STANDBY_MODEL: "backup", EMBED_PROVIDER: "fake", RERANK_PROVIDER: "passthrough" });
    expect(parts.chat.id).toBe("fake:main");
    expect(parts.standbyChat?.id).toBe("fake:backup");
  });
  it("has no standby when none is set", () => expect(modelPartsFromEnv({ CHAT_PROVIDER: "fake", EMBED_PROVIDER: "fake" }).standbyChat).toBeUndefined());
  it("fails on an unknown provider instead of falling back", () => expect(() => modelPartsFromEnv({ CHAT_PROVIDER: "nope" })).toThrow(/provider/i));
  it("a backup key alone is refused: nobody can tell whose it is", () => expect(() => modelPartsFromEnv({ CHAT_PROVIDER: "fake", EMBED_PROVIDER: "fake", CHAT_STANDBY_MODEL: "b", CHAT_STANDBY_API_KEY: "k" })).toThrow(/CHAT_STANDBY_PROVIDER/));
  it("a backup model at another company has its own address and key, and never gets the main one's", async () => {
    const sent: { url: string; key: string | null }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => { const h = new Headers(init.headers); sent.push({ url: String(url), key: h.get("authorization") ?? h.get("x-api-key") }); return new Response(JSON.stringify({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] })); }) as typeof fetch;
    const env = { CHAT_PROVIDER: "anthropic", CHAT_MODEL: "main", CHAT_API_KEY: "claude-key", CHAT_STANDBY_PROVIDER: "openai-compatible", CHAT_STANDBY_MODEL: "backup", EMBED_PROVIDER: "fake", fetcher };
    const req = { system: "s", messages: [{ role: "user" as const, content: "q" }], maxOutputTokens: 5 };
    expect(() => modelPartsFromEnv(env)).toThrow(/CHAT_STANDBY_BASE_URL/);
    await modelPartsFromEnv({ ...env, CHAT_STANDBY_BASE_URL: "https://backup.example/v1" }).standbyChat!.chat(req);
    await modelPartsFromEnv({ ...env, CHAT_STANDBY_BASE_URL: "https://backup.example/v1", CHAT_STANDBY_API_KEY: "backup-key" }).standbyChat!.chat(req);
    // The same provider at another address is another owner too.
    await modelPartsFromEnv({ ...env, CHAT_PROVIDER: "openai-compatible", CHAT_BASE_URL: "https://main.example/v1", CHAT_STANDBY_BASE_URL: "https://backup.example/v1", CHAT_STANDBY_PROVIDER: undefined }).standbyChat!.chat(req);
    // An address without a provider: only the openai-compatible connection takes one, so that is what is meant. The key must not go to the main model's company.
    await modelPartsFromEnv({ ...env, CHAT_STANDBY_BASE_URL: "https://backup.example/v1", CHAT_STANDBY_API_KEY: "backup-key", CHAT_STANDBY_PROVIDER: undefined }).standbyChat!.chat(req);
    expect(sent).toEqual([null, "Bearer backup-key", null, "Bearer backup-key"].map((key) => ({ url: "https://backup.example/v1/chat/completions", key })));
  });
});
