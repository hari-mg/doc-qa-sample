// Claude's reply in pieces (platform.claude.com, "Streaming messages" and "Errors", read 2026-12-31): the text comes as it is written, and a stream that breaks off or carries an error is never taken for a whole reply.
import { describe, expect, it } from "vitest";
import { createChatModel } from "../../src/adapters/index.ts";

type Event = Record<string, unknown>;
const start = { type: "message_start", message: { usage: { input_tokens: 5000, output_tokens: 1 } } }, text = (t: string) => ({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text: t } }), stop = { type: "message_stop" };
const end = (reason = "end_turn", more: object = {}) => ({ type: "message_delta", delta: { stop_reason: reason, ...more }, usage: { output_tokens: 640 } });
/** The bytes arrive in pieces of `size`, so an event, and a letter of two bytes, can be cut anywhere. */
function reply(events: Event[], size = 7): Response {
  const bytes = new TextEncoder().encode(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } }), { headers: { "content-type": "text/event-stream; charset=utf-8", "request-id": "req_9" } });
}
async function go(res: Response) {
  const heard: string[] = []; let sent: { stream?: boolean } = {};
  const chat = createChatModel({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "claude-sonnet-5-6", CHAT_API_KEY: "k", fetcher: (async (_u: string, i: RequestInit) => { sent = JSON.parse(String(i.body)); return res; }) as typeof fetch });
  const out = await chat.chat({ system: "s", messages: [{ role: "user", content: "q" }], maxOutputTokens: 700, temperature: 0, onText: (t) => heard.push(t) }).then((r) => ({ r }), (e: Error & Record<string, unknown>) => ({ e }));
  return { heard, sent, ...(out as { r?: { text: string; usage: object }; e?: Error & Record<string, unknown> }) };
}

describe("a reply in pieces", () => {
  it("asks for a stream, passes each piece on, and returns the whole text with what it cost", async () => {
    const x = await go(reply([start, { type: "ping" }, { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "hm" } }, text("Für "), text("$89."), end(), stop]));
    expect(x.sent.stream).toBe(true);
    expect(x.heard).toEqual(["Für ", "$89."]);
    expect(x.r).toMatchObject({ text: "Für $89.", usage: { inputTokens: 5000, outputTokens: 640 } });
  });
  it("one that breaks off is not an answer, and what it cost so far is known", async () => {
    for (const events of [[start, text("It is $8")], [start, text("It is $89."), end()]]) expect((await go(reply(events))).e).toMatchObject({ name: "Down", failure: { kind: "down", said: "cut off" }, usage: { inputTokens: 5000 } });
  });
  it("an error in the middle is that error", async () => {
    const x = await go(reply([start, text("It is"), { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, end(), stop]));
    expect(x.e).toMatchObject({ name: "Busy", failure: { kind: "busy", type: "overloaded_error" } });
  });
  it("a refusal keeps its kind, and a cut-off reply is not used", async () => {
    expect((await go(reply([start, end("refusal", { stop_details: { type: "refusal", category: "cyber" } }), stop]))).e).toMatchObject({ refused: true, failure: { kind: "refusal", said: "cyber", request_id: "req_9" }, usage: { outputTokens: 640 } });
    expect((await go(reply([start, text("It"), end("max_tokens"), stop]))).e).toMatchObject({ name: "BadOutput", usage: { inputTokens: 5000, outputTokens: 640 } });
  });
});
