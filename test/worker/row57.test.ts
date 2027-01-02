import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createChatModel } from "../../src/adapters/index.ts";
import type { ChatModel } from "../../src/ports/model.ts";
import { ask, citesFirst, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// Row 57 (2026-12-30): one live question waited 52 seconds and got no answer. Two replies in a row ran into the length limit, each about 25 seconds long.
beforeEach(resetDb);
const QUESTION = "How long is the labour warranty on a repair?";
const never = () => new Promise<never>(() => {});
const timed = async (chat: ChatModel, over: object = {}, ms = "1500") => { const t = Date.now(); const r = await ask(await makeDeps({ chat, ...over }), QUESTION, { env: { CHAT_TIMEOUT_MS: ms } }); return { r, body: (await r.json()) as { status?: string; message?: string; model?: string; live_left?: number }, took: Date.now() - t }; };

// Two calls of 1.5 seconds. With 300 ms a search that took a quarter of a second longer on a busy computer left no time for the second call, rightly, and the test failed (8 of 9 runs, 2 Jan 2027).
// The bound leaves room for such a computer too; without the limit these wait for ever.
describe("57: a question never waits longer than two calls may take", { timeout: 20_000 }, () => {
  it("a model that stays silent: the plain error after two tries, and the question is given back", async () => {
    let calls = 0;
    const { r, body, took } = await timed({ id: "fake:main", chat: () => { calls++; return never(); } });
    expect(r.status).toBe(502);
    expect(body.message).toBe("Something went wrong on our side. Try again, or try an example.");
    expect(calls).toBe(2);
    expect(took).toBeLessThan(10_000);
    expect((await env.DB.prepare("SELECT COALESCE(SUM(questions), 0) AS n FROM visitor_days WHERE visitor_hash NOT LIKE 'failed:%'").first<{ n: number }>())!.n).toBe(0);
  });
  it("a silent main model: the backup answers, asked for less", async () => {
    let user = "";
    const standby = scriptedChat("fake:standby", (req) => { user = req.messages[0]!.content; return citesFirst()(req); });
    const { body } = await timed({ id: "fake:main", chat: never }, { standbyChat: standby });
    expect(body).toMatchObject({ status: "answered", model: "fake:standby" });
    expect(user).toMatch(/at most three/);
  });
  it("a model that writes too long gets one shorter try, on the live adapter", async () => {
    const users: string[] = [];
    const AI = { run: async (_m: string, input: { messages: { content: string }[] }) => {
      users.push(input.messages.at(-1)!.content);
      return users.length === 1 ? { choices: [{ finish_reason: "length", message: { content: '{"status":"answered","parts":[{"text":"Lab' } }], usage: { prompt_tokens: 3673, completion_tokens: 700 } }
        : { choices: [{ finish_reason: "stop", message: { content: refusalJson } }], usage: { prompt_tokens: 3700, completion_tokens: 60 } };
    } };
    const { r } = await timed(createChatModel({ CHAT_PROVIDER: "workers-ai", CHAT_MODEL: "@cf/google/gemma-4-26b-a4b-it", AI }), {}, "5000");
    expect(r.status).toBe(200);
    expect(users).toHaveLength(2);
    expect(users[1]).toMatch(/too long[^]*at most three/);
  });
  it("an extra look gets only the time that is left, and the answer in hand stands", async () => {
    let calls = 0;
    const slow = { id: "fake:main", chat: async (req: Parameters<ChatModel["chat"]>[0]) => {
      if (++calls > 1) return never();
      await new Promise((r) => setTimeout(r, 250));
      const a = JSON.parse(citesFirst()(req));
      return { text: JSON.stringify({ ...a, missing: "labour warranty dates" }), usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 };
    } } satisfies ChatModel;
    const { body, took } = await timed(slow);
    expect(body.status).toBe("answered");
    expect(took).toBeLessThan(10_000);
  });
});
