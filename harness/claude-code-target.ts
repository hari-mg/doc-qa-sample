// The working model's target (SPEC 7.4, D-63): Claude Sonnet through Claude Code on Hari's Mac, for eval runs only. Never in the Worker.
// It asks the demo's own POST /api/retrieve (harness key) for the same chunks and the same prompt the answer path builds, sends that prompt to
// `claude -p`, and passes the reply through the same parse and verify code the Worker uses, so the score measures the model and nothing else.
// Ported from lead-to-crm's `ClaudeCode` class (eval/run_eval.py): `claude -p` with no tools, no settings files, no session and an empty working
// folder, and no API key or cloud-provider switch in its environment, so it can only use Hari's plan sign-in and nothing can bill.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseModelAnswer } from "../src/answer.ts";
import { BadOutput } from "../src/errors.ts";
import type { Chunk, PageText } from "../src/types.ts";
import { verifyAnswer } from "../src/verify.ts";
import { TargetPaused, type Target } from "./target.ts";
import type { AskResponse, LogRow, RetrievedChunk } from "./types.ts";

export type RunnerResult = { stdout: string; stderr: string; status: number | null; timedOut?: boolean; spawnError?: string };
export type EnvBag = Record<string, string | undefined>;
export type Runner = (cmd: string[], opts: { input: string; cwd: string; env: EnvBag; timeoutMs: number }) => Promise<RunnerResult>;

/** The real runner: starts the command, writes the prompt to its standard input, and kills it when the time is up. */
export const spawnRunner: Runner = (cmd, { input, cwd, env, timeoutMs }) => new Promise((resolve) => {
  let out = "", err = "", timedOut = false, done = false;
  const finish = (r: RunnerResult) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
  const child = spawn(cmd[0]!, cmd.slice(1), { cwd, env: env as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"] });
  const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  child.on("error", (e) => finish({ stdout: out, stderr: err, status: null, spawnError: e.message }));
  child.on("close", (status) => finish({ stdout: out, stderr: err, status, timedOut }));
  child.stdin.on("error", () => {}); // the child may exit before it reads everything
  child.stdin.end(input);
});

type Options = { baseUrl: string; harnessKey: string; model?: string; effort?: string; runner?: Runner; fetcher?: typeof fetch; env?: EnvBag; timeoutMs?: number };
type Retrieval = { retrieved: RetrievedChunk[]; prompt: { version: string; system: string; user: string }; chunks: Chunk[]; pages: PageText[] };
type Reply = { text: string; usage: { inputTokens: number; outputTokens: number }; costUsd: number; model: string };

/** Claude Code lists every model it used; a small helper (Haiku) can come first. The model that answered is the one that cost the most (the first listed when no cost is given). */
function answeringModel(usage: Record<string, unknown> | undefined): string | undefined {
  const cost = (v: unknown) => (typeof (v as { costUSD?: unknown })?.costUSD === "number" ? (v as { costUSD: number }).costUSD : 0);
  let best: string | undefined, bestCost = -1;
  for (const [name, v] of Object.entries(usage ?? {})) if (cost(v) > bestCost) { best = name; bestCost = cost(v); }
  return best;
}

const SECRET_ENV = /^(ANTHROPIC_|CLAUDE_CODE_USE_|AWS_BEARER_TOKEN)/;
const LIMIT_WORDS = /usage limit|rate limit|quota|limit reached/i;

export class ClaudeCodeTarget implements Target {
  private baseUrl: string;
  private harnessKey: string;
  private model: string;
  private effort: string | undefined;
  private runner: Runner;
  private fetcher: typeof fetch;
  private env: EnvBag;
  private timeoutMs: number;
  private cwd: string;

  constructor(o: Options) {
    this.baseUrl = o.baseUrl; this.harnessKey = o.harnessKey; this.model = o.model ?? "sonnet"; this.effort = o.effort;
    this.runner = o.runner ?? spawnRunner; this.fetcher = o.fetcher ?? fetch; this.env = o.env ?? process.env; this.timeoutMs = o.timeoutMs ?? 180_000;
    this.cwd = mkdtempSync(join(tmpdir(), "claude-code-eval-")); // empty on purpose: no CLAUDE.md, no project files
  }

  command(system: string): string[] {
    const cmd = ["claude", "-p", "--model", this.model, "--system-prompt", system, "--tools", "", "--setting-sources", "", "--output-format", "json", "--no-session-persistence", "--disable-slash-commands"];
    return this.effort ? [...cmd, "--effort", this.effort] : cmd;
  }

  private childEnv(): EnvBag {
    return Object.fromEntries(Object.entries(this.env).filter(([k, v]) => v !== undefined && !SECRET_ENV.test(k)));
  }

  private async retrieve(question: string, second?: { more: string; have: string[] }): Promise<Retrieval> {
    const res = await this.fetcher(new URL("/api/retrieve", this.baseUrl), { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${this.harnessKey}` }, body: JSON.stringify(second ? { question, more: second.more, have: second.have } : { question }) });
    const text = await res.text();
    if (!res.ok) {
      if (res.status === 503 && /"paused"\s*:\s*true/.test(text)) throw new TargetPaused(`target is paused: ${text.slice(0, 200)}`);
      throw new Error(`retrieve answered HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    return JSON.parse(text) as Retrieval;
  }

  private async runClaude(system: string, user: string): Promise<Reply> {
    const r = await this.runner(this.command(system), { input: user, cwd: this.cwd, env: this.childEnv(), timeoutMs: this.timeoutMs });
    if (r.spawnError) throw new Error(`could not run claude: ${r.spawnError}`);
    if (r.timedOut) throw new Error(`claude timed out after ${this.timeoutMs} ms`);
    let data: { is_error?: boolean; api_error_status?: number; result?: unknown; usage?: Record<string, number>; total_cost_usd?: number; modelUsage?: Record<string, unknown> };
    try { data = JSON.parse(r.stdout); } catch { throw new Error(`claude returned no JSON (exit ${r.status}): ${r.stderr.slice(0, 200)}`); }
    if (data.is_error) {
      const text = String(data.result ?? "");
      if (data.api_error_status === 429 || LIMIT_WORDS.test(text)) throw new TargetPaused(`claude plan limit: ${text.slice(0, 200)}`);
      throw new Error(`claude error ${data.api_error_status}: ${text.slice(0, 200)}`);
    }
    const u = data.usage ?? {};
    return {
      text: String(data.result ?? ""),
      usage: { inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), outputTokens: u.output_tokens ?? 0 },
      costUsd: data.total_cost_usd ?? 0,
      model: answeringModel(data.modelUsage) ?? this.model,
    };
  }

  async ask(question: string): Promise<AskResponse> {
    const started = Date.now();
    let { retrieved, prompt, chunks, pages } = await this.retrieve(question);
    // The demo tries a second time when a reply is not the JSON asked for (SPEC 3.1); both calls are charged.
    let usage = { inputTokens: 0, outputTokens: 0 }, cost = 0, model = this.model, raw: ReturnType<typeof parseModelAnswer> | undefined, why = "";
    for (let attempt = 1; attempt <= 2 && !raw; attempt++) {
      const reply = await this.runClaude(prompt.system, prompt.user);
      usage = { inputTokens: usage.inputTokens + reply.usage.inputTokens, outputTokens: usage.outputTokens + reply.usage.outputTokens };
      cost += reply.costUsd; model = reply.model;
      try { raw = parseModelAnswer(reply.text); } catch (e) { if (!(e instanceof BadOutput)) throw e; why = e.message; }
    }
    if (!raw) throw new Error(`the model's reply was unusable twice (${why})`);
    // The second search (SPEC 3.1 step 5b), as the Worker does it: one extra round, the first answer kept when anything in it fails. A pause is not a failure.
    let second: AskResponse["second_search"];
    if (raw.missing && raw.status !== "handoff") {
      const query = raw.missing;
      try {
        const next = await this.retrieve(question, { more: query, have: chunks.map((c) => c.id) });
        const reply = await this.runClaude(next.prompt.system, next.prompt.user);
        usage = { inputTokens: usage.inputTokens + reply.usage.inputTokens, outputTokens: usage.outputTokens + reply.usage.outputTokens };
        cost += reply.costUsd; model = reply.model;
        let again: ReturnType<typeof parseModelAnswer>;
        try { again = parseModelAnswer(reply.text); } catch (e) { if (!(e instanceof BadOutput)) throw e; throw new Error(`the second reply was unusable (${e.message})`); }
        const had = new Set(chunks.map((c) => c.id));
        second = { query, added: next.chunks.map((c) => c.id).filter((id) => !had.has(id)) };
        raw = again; ({ retrieved, chunks, pages } = next);
      } catch (e) {
        if (e instanceof TargetPaused) throw e;
        second = { query, added: [], kept_first: e instanceof Error ? e.message : String(e) };
      }
    }
    const verified = verifyAnswer(raw, chunks, pages);
    return {
      request_id: "", status: verified.status, parts: verified.parts, retrieved, model: `claude-code:${model}`, usage, neurons: 0,
      latency_ms: Date.now() - started, pages_reported: true, api_price_equivalent_usd: cost, ...(second ? { second_search: second } : {}),
    };
  }

  /** The Worker writes no answer-log row for a reply produced on the Mac, so the log mark is "not checked" for this run (the demo-model run checks it). */
  async log(_requestId: string): Promise<LogRow | null | undefined> { return undefined; }
}
