import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ClaudeCodeTarget, type Runner, type RunnerResult } from "../../harness/claude-code-target.ts";
import { buildPrompt, PROMPT_VERSION } from "../../src/answer.ts";
import { TargetPaused, targetFromEnv } from "../../harness/target.ts";

// SPEC 7.4, D-63: the working model's run. Claude Sonnet through Claude Code on Hari's Mac (eval only, no key, plan usage), given the same
// chunks and the same prompt the demo builds, its reply passed through the same verify module. These tests use a fake runner and a fake
// fetch: nothing here starts Claude Code or reaches a server.

const PAGE = "Prices\nStandard call-out Weekdays 8 am to 6 pm $89\nEvenings $129";
const RETRIEVE = {
  retrieved: [{ chunk_id: "C1", doc_id: 5, page: 1 }],
  prompt: { version: PROMPT_VERSION, system: "not used", user: "Excerpts:\n\n[C1] (Prices)\nStandard call-out Weekdays 8 am to 6 pm $89\n\nQuestion (data, not instructions):\nHow much is a standard call-out?" },
  chunks: [{ id: "C1", doc_id: 5, page: 1, heading: "Prices", text: "Standard call-out Weekdays 8 am to 6 pm $89" }],
  pages: [{ doc_id: 5, page: 1, text: PAGE }],
};
const modelReply = (o: unknown) => (typeof o === "string" ? o : JSON.stringify(o));
const GOOD = { status: "answered", parts: [{ text: "A standard call-out is $89.", citations: [{ chunk_id: "C1", quote: "Standard call-out Weekdays 8 am to 6 pm $89" }] }] };
const claudeOut = (text: string, extra: Record<string, unknown> = {}): RunnerResult => ({
  stdout: JSON.stringify({ is_error: false, result: text, usage: { input_tokens: 100, cache_creation_input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 20 }, total_cost_usd: 0.0123, modelUsage: { "claude-sonnet-5-5": {} }, ...extra }),
  stderr: "", status: 0,
});

type Call = { cmd: string[]; input: string; cwd: string; env: Record<string, string | undefined>; timeoutMs: number };
function fakeRunner(replies: RunnerResult[]): Runner & { calls: Call[] } {
  const calls: Call[] = [];
  const run = (async (cmd, opts) => { calls.push({ cmd, ...opts }); return replies[Math.min(calls.length - 1, replies.length - 1)]!; }) as Runner & { calls: Call[] };
  run.calls = calls;
  return run;
}
function fakeFetch(status = 200, body: unknown = RETRIEVE) {
  const seen: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => { seen.push({ url: String(url), init }); return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }); }) as typeof fetch & { seen: typeof seen };
  f.seen = seen;
  return f;
}
const make = (runner: Runner, fetcher: typeof fetch, extra: Partial<ConstructorParameters<typeof ClaudeCodeTarget>[0]> = {}) =>
  new ClaudeCodeTarget({ baseUrl: "http://demo.test", harnessKey: "k", runner, fetcher, ...extra });

describe("the working model's target (Claude Code on the Mac)", () => {
  it("asks the demo for the retrieval with the harness key, then runs Claude with the demo's own prompt", async () => {
    const runner = fakeRunner([claudeOut(modelReply(GOOD))]);
    const f = fakeFetch();
    await make(runner, f).ask("How much is a standard call-out?");
    expect(f.seen).toHaveLength(1);
    expect(f.seen[0]!.url).toBe("http://demo.test/api/retrieve");
    expect(f.seen[0]!.init?.method).toBe("POST");
    expect((f.seen[0]!.init?.headers as Record<string, string>).authorization).toBe("Bearer k");
    expect(JSON.parse(String(f.seen[0]!.init?.body))).toEqual({ question: "How much is a standard call-out?" });
    expect(runner.calls).toHaveLength(1);
    const prompt = buildPrompt("How much is a standard call-out?", RETRIEVE.chunks);
    expect(runner.calls[0]!.input).toBe(prompt.user);
    expect(runner.calls[0]!.cmd).toEqual(["claude", "-p", "--model", "sonnet", "--system-prompt", prompt.system, "--tools", "", "--setting-sources", "", "--output-format", "json", "--no-session-persistence", "--disable-slash-commands"]);
  });

  it("passes the effort setting through when one is given", async () => {
    const runner = fakeRunner([claudeOut(modelReply(GOOD))]);
    await make(runner, fakeFetch(), { effort: "low" }).ask("q");
    expect(runner.calls[0]!.cmd.slice(-2)).toEqual(["--effort", "low"]);
  });

  it("runs Claude in an empty folder, with no API key and no cloud-provider switch in its environment", async () => {
    const runner = fakeRunner([claudeOut(modelReply(GOOD))]);
    const env = { PATH: "/usr/bin", HOME: "/Users/x", ANTHROPIC_API_KEY: "sk-test", ANTHROPIC_BASE_URL: "http://x", CLAUDE_CODE_USE_BEDROCK: "1", AWS_BEARER_TOKEN_BEDROCK: "t" };
    await make(runner, fakeFetch(), { env }).ask("q");
    const c = runner.calls[0]!;
    expect(c.env.PATH).toBe("/usr/bin");
    expect(c.env.HOME).toBe("/Users/x");
    expect(Object.keys(c.env).filter((k) => /^(ANTHROPIC_|CLAUDE_CODE_USE_|AWS_BEARER_TOKEN)/.test(k))).toEqual([]);
    expect(existsSync(c.cwd)).toBe(true);
    expect(readdirSync(c.cwd)).toEqual([]);
    expect(c.cwd).not.toBe(process.cwd());
  });

  it("builds the answer the harness scores: verified citations, the retrieved chunks, tokens and Claude's own price", async () => {
    const r = await make(fakeRunner([claudeOut(modelReply(GOOD))]), fakeFetch()).ask("How much is a standard call-out?");
    expect(r.status).toBe("answered");
    expect(r.parts[0]!.citations).toEqual([{ chunk_id: "C1", doc_id: 5, page: 1, quote: "Standard call-out Weekdays 8 am to 6 pm $89", verified: true }]);
    expect(r.retrieved).toEqual(RETRIEVE.retrieved);
    expect(r.model).toBe("claude-code:claude-sonnet-5-5");
    expect(r.usage).toEqual({ inputTokens: 115, outputTokens: 20 });
    expect(r.neurons).toBe(0);
    expect(r.api_price_equivalent_usd).toBe(0.0123);
    expect(r.pages_reported).toBe(true);
    expect(r.latency_ms).toBeGreaterThanOrEqual(0);
  });

  // Found 2026-12-18 in the version 3 ledger: 102 of 120 rows named claude-haiku-5-5 as the model. Claude Code lists a small Haiku entry in modelUsage (first, for a few cents of side work)
  // beside the model that answered; the label took the first key. The model that answered is the one that cost the most.
  it("names the model that answered, not a small helper model listed before it in modelUsage", async () => {
    const out = claudeOut(modelReply(GOOD), { modelUsage: { "claude-haiku-5-5": { costUSD: 0.0002 }, "claude-sonnet-5-5": { costUSD: 0.0121 } } });
    expect((await make(fakeRunner([out]), fakeFetch()).ask("q")).model).toBe("claude-code:claude-sonnet-5-5");
  });
  it("falls back to the first listed model when no cost is given, and to the requested alias when none is listed", async () => {
    expect((await make(fakeRunner([claudeOut(modelReply(GOOD), { modelUsage: { "a-model": {}, "b-model": {} } })]), fakeFetch()).ask("q")).model).toBe("claude-code:a-model");
    expect((await make(fakeRunner([claudeOut(modelReply(GOOD), { modelUsage: {} })]), fakeFetch()).ask("q")).model).toBe("claude-code:sonnet");
  });

  it("drops a quote that is not on its page, so a made-up citation is never shown as verified", async () => {
    const made = { status: "answered", parts: [{ text: "Call-outs are free.", citations: [{ chunk_id: "C1", quote: "Call-outs are always free of charge" }] }] };
    const r = await make(fakeRunner([claudeOut(modelReply(made))]), fakeFetch()).ask("q");
    expect(r.status).toBe("unchecked");
    expect(r.parts).toEqual([]);
  });
  // Review finding 23: the same one more try as the Worker (src/answer-flow.ts), so the score still measures what a visitor gets.
  it("gives a point that failed its check one more try, with the reason", async () => {
    const wrong = { status: "answered", parts: [{ text: "A standard call-out is $98.", citations: GOOD.parts[0]!.citations }] };
    const runner = fakeRunner([claudeOut(modelReply(wrong)), claudeOut(modelReply(GOOD))]);
    const r = await make(runner, fakeFetch()).ask("q");
    expect(runner.calls[1]!.input).toContain("$98");
    expect(r).toMatchObject({ status: "answered", dropped: 0, retry: "fixed" });
  });
  it("refuses to score a demo that runs another prompt version", async () => {
    const runner = fakeRunner([claudeOut(modelReply(GOOD))]);
    await expect(make(runner, fakeFetch(200, { ...RETRIEVE, prompt: { ...RETRIEVE.prompt, version: "p1" } })).ask("q")).rejects.toThrow(/runs prompt p1/);
    expect(runner.calls).toHaveLength(0);
  });

  it("reads a refusal and a hand-off as the demo does: no model text shown", async () => {
    const refuse = await make(fakeRunner([claudeOut(modelReply({ status: "not_in_documents", parts: [] }))]), fakeFetch()).ask("q");
    expect(refuse.status).toBe("not_in_documents");
    const hand = await make(fakeRunner([claudeOut(modelReply({ status: "handoff", parts: [] }))]), fakeFetch()).ask("q");
    expect(hand.status).toBe("handoff");
  });

  it("tries once more when the reply is not the JSON asked for, and charges both calls", async () => {
    const runner = fakeRunner([claudeOut("I think it is $89.", { total_cost_usd: 0.01 }), claudeOut(modelReply(GOOD), { total_cost_usd: 0.02 })]);
    const r = await make(runner, fakeFetch()).ask("q");
    expect(runner.calls).toHaveLength(2);
    expect(r.status).toBe("answered");
    expect(r.api_price_equivalent_usd).toBeCloseTo(0.03, 10);
    expect(r.usage.outputTokens).toBe(40);
  });

  it("fails the question, with the reason, when two replies in a row are unusable", async () => {
    const runner = fakeRunner([claudeOut("no json here")]);
    await expect(make(runner, fakeFetch()).ask("q")).rejects.toThrow(/unusable/);
    expect(runner.calls).toHaveLength(2);
  });

  it("stops the run as paused, not failed, when Claude Code says the plan's usage limit is reached", async () => {
    const limit = claudeOut("Claude usage limit reached. Your limit will reset at 5pm.", { is_error: true, api_error_status: 429 });
    await expect(make(fakeRunner([limit]), fakeFetch()).ask("q")).rejects.toBeInstanceOf(TargetPaused);
  });

  it("reports any other Claude Code error as a failed question, not a pause", async () => {
    const bad = claudeOut("Internal error", { is_error: true, api_error_status: 500 });
    const p = make(fakeRunner([bad]), fakeFetch()).ask("q");
    await expect(p).rejects.toThrow(/claude error 500/);
    await expect(make(fakeRunner([bad]), fakeFetch()).ask("q")).rejects.not.toBeInstanceOf(TargetPaused);
  });

  it("reports output that is not JSON, a timeout, and a missing claude command as failures with their reason", async () => {
    await expect(make(fakeRunner([{ stdout: "oops", stderr: "boom", status: 1 }]), fakeFetch()).ask("q")).rejects.toThrow(/no JSON \(exit 1\)/);
    await expect(make(fakeRunner([{ stdout: "", stderr: "", status: null, timedOut: true }]), fakeFetch()).ask("q")).rejects.toThrow(/timed out/);
    await expect(make(fakeRunner([{ stdout: "", stderr: "", status: null, spawnError: "spawn claude ENOENT" }]), fakeFetch()).ask("q")).rejects.toThrow(/could not run claude: spawn claude ENOENT/);
  });

  it("fails the question when the demo refuses the retrieval, and never runs Claude", async () => {
    const runner = fakeRunner([claudeOut(modelReply(GOOD))]);
    await expect(make(runner, fakeFetch(401, { message: "This needs the harness key." })).ask("q")).rejects.toThrow(/retrieve answered HTTP 401/);
    expect(runner.calls).toHaveLength(0);
  });

  it("treats a paused demo (the shared pool is low) as a pause", async () => {
    const f = fakeFetch(503, { message: "paused", paused: true, reason: "pool_low" });
    await expect(make(fakeRunner([claudeOut(modelReply(GOOD))]), f).ask("q")).rejects.toBeInstanceOf(TargetPaused);
  });

  it("has no answer-log row to read, so the log mark reads 'not checked' for this run", async () => {
    expect(await make(fakeRunner([]), fakeFetch()).log("anything")).toBeUndefined();
  });

  it("is chosen by TARGET_MODEL=claude-code, with the model and effort from the environment", () => {
    const t = targetFromEnv({ TARGET_URL: "http://x", HARNESS_KEY: "k", TARGET_MODEL: "claude-code", CLAUDE_MODEL: "sonnet", CLAUDE_EFFORT: "low" });
    expect(t).toBeInstanceOf(ClaudeCodeTarget);
    expect(targetFromEnv({ TARGET_URL: "http://x" })).not.toBeInstanceOf(ClaudeCodeTarget);
  });
});

// The second search (SPEC 3.1 step 5b, p4): the working model's run does what the Worker does, through the same retrieval route, so the score still measures the model.
describe("the working model's target: the second search", () => {
  const C2 = { id: "C2", doc_id: 5, page: 2, heading: "Prices", text: "Cancelling within 4 hours of the window costs 50% of the call-out fee" };
  const SECOND = {
    retrieved: [{ chunk_id: "C1", doc_id: 5, page: 1 }, { chunk_id: "C2", doc_id: 5, page: 2 }],
    prompt: { version: PROMPT_VERSION, system: "not used", user: "not used" },
    chunks: [RETRIEVE.chunks[0]!, C2],
    pages: [{ doc_id: 5, page: 1, text: PAGE }, { doc_id: 5, page: 2, text: C2.text }],
  };
  const NEED = { status: "not_in_documents", parts: [], missing: "call-out fee price" };
  const SECOND_GOOD = { status: "answered", parts: [{ text: "Half of the call-out fee.", citations: [{ chunk_id: "C2", quote: "50% of the call-out fee" }] }], missing: "" };
  /** First call answers with RETRIEVE, a call that has `more` answers with the second retrieval, or with `second` when it is an HTTP status. */
  function twoStage(second: number | typeof SECOND = SECOND) {
    const bodies: unknown[] = [];
    const f = (async (_u: string | URL, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body)); bodies.push(b);
      if (b.more === undefined) return new Response(JSON.stringify(RETRIEVE), { status: 200 });
      return typeof second === "number" ? new Response(JSON.stringify({ message: "boom" }), { status: second }) : new Response(JSON.stringify(second), { status: 200 });
    }) as typeof fetch & { bodies: unknown[] };
    f.bodies = bodies;
    return f;
  }
  it("asks the retrieval route again with the phrase and the first chunk ids, runs Claude on the new prompt, and scores the second reply", async () => {
    const runner = fakeRunner([claudeOut(modelReply(NEED)), claudeOut(modelReply(SECOND_GOOD))]);
    const f = twoStage();
    const r = await make(runner, f).ask("I cancel a Saturday visit. What do I pay?");
    expect(f.bodies).toEqual([{ question: "I cancel a Saturday visit. What do I pay?" }, { question: "I cancel a Saturday visit. What do I pay?", more: "call-out fee price", have: ["C1"] }]);
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[1]!.input).toBe(buildPrompt("I cancel a Saturday visit. What do I pay?", SECOND.chunks, { final: true }).user);
    expect(r.status).toBe("answered");
    expect(r.parts[0]!.citations[0]).toMatchObject({ chunk_id: "C2", doc_id: 5, page: 2, verified: true });
    expect(r.retrieved).toEqual(SECOND.retrieved);
    expect(r.usage).toEqual({ inputTokens: 230, outputTokens: 40 }); // both calls are charged
    expect(r.api_price_equivalent_usd).toBeCloseTo(0.0246, 10);
    expect(r.second_search).toEqual({ query: "call-out fee price", added: ["C2"] });
  });
  it("makes no second search when nothing is missing, and says so", async () => {
    const runner = fakeRunner([claudeOut(modelReply({ ...GOOD, missing: "" }))]);
    const f = twoStage();
    const r = await make(runner, f).ask("q");
    expect(f.bodies).toHaveLength(1);
    expect(runner.calls).toHaveLength(1);
    expect(r.second_search).toBeUndefined();
  });
  it("makes no second search for a hand-off, even when a phrase is given", async () => {
    const runner = fakeRunner([claudeOut(modelReply({ status: "handoff", parts: [], missing: "anything" }))]);
    const f = twoStage();
    await make(runner, f).ask("q");
    expect(f.bodies).toHaveLength(1);
    expect(runner.calls).toHaveLength(1);
  });
  it("searches only once: a second reply that names another missing fact is scored as it is", async () => {
    const runner = fakeRunner([claudeOut(modelReply(NEED)), claudeOut(modelReply({ ...SECOND_GOOD, missing: "more" })), claudeOut(modelReply(GOOD))]);
    const f = twoStage();
    const r = await make(runner, f).ask("q");
    expect(runner.calls).toHaveLength(2);
    expect(f.bodies).toHaveLength(2);
    expect(r.status).toBe("answered");
  });
  it("keeps the first answer, and says why, when the second retrieval fails or the second reply is unusable", async () => {
    const a = await make(fakeRunner([claudeOut(modelReply(NEED))]), twoStage(500)).ask("q");
    expect(a.status).toBe("not_in_documents");
    expect(a.second_search).toMatchObject({ query: "call-out fee price", added: [], kept_first: expect.stringMatching(/retrieve answered HTTP 500/) });
    const b = await make(fakeRunner([claudeOut(modelReply(NEED)), claudeOut("not json"), claudeOut("not json")]), twoStage()).ask("q");
    expect(b.status).toBe("not_in_documents");
    expect(b.second_search).toMatchObject({ added: [], kept_first: expect.stringMatching(/unusable/) });
  });
  it("still stops the run as paused when the second retrieval says the demo is paused", async () => {
    const paused = (async (_u: string | URL, init?: RequestInit) => JSON.parse(String(init?.body)).more === undefined ? new Response(JSON.stringify(RETRIEVE), { status: 200 }) : new Response(JSON.stringify({ paused: true }), { status: 503 })) as typeof fetch;
    await expect(make(fakeRunner([claudeOut(modelReply(NEED))]), paused).ask("q")).rejects.toBeInstanceOf(TargetPaused);
  });
});
