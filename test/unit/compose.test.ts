import { describe, expect, it } from "vitest";
import { modelPartsFromEnv } from "../../src/compose.ts";

// SPEC 8 names the settings; a misnamed one must fail a test, not a deploy (batch 2's audit: CHAT_STANDBY_MODEL was read under another name).
describe("model parts from environment values", () => {
  it("builds the standby model from CHAT_STANDBY_MODEL, with the same provider", () => {
    const parts = modelPartsFromEnv({ CHAT_PROVIDER: "fake", CHAT_MODEL: "main", CHAT_STANDBY_MODEL: "backup", EMBED_PROVIDER: "fake", RERANK_PROVIDER: "passthrough" });
    expect(parts.chat.id).toBe("fake:main");
    expect(parts.standbyChat?.id).toBe("fake:backup");
  });
  it("has no standby when none is set", () => expect(modelPartsFromEnv({ CHAT_PROVIDER: "fake", EMBED_PROVIDER: "fake" }).standbyChat).toBeUndefined());
  it("fails on an unknown provider instead of falling back", () => expect(() => modelPartsFromEnv({ CHAT_PROVIDER: "nope" })).toThrow(/provider/i));
});
