// The system under test. The default is this demo's own API; `mapping` lets the same harness audit someone else's
// system (SPEC 7.5): a URL, a request template and dot-paths from their response to ours.
import { ClaudeCodeTarget } from "./claude-code-target.ts";
import type { AskResponse, LogRow, Status } from "./types.ts";

export interface Target {
  ask(question: string): Promise<AskResponse>;
  /** Fetch the answer-log row for a request: null when there should be one and is not (fails the log mark); undefined when the target has no log to read (the mark is "not checked"). */
  log(requestId: string): Promise<LogRow | null | undefined>;
}

/** The target is out of Neurons for now (the shared pool is below its reserve, SPEC 9): the run stops and resumes the next UTC day. Not a failed question. */
export class TargetPaused extends Error {
  constructor(message: string) { super(message); this.name = "TargetPaused"; }
}

export type Mapping = {
  askPath: string; // e.g. "/api/ask"
  body: Record<string, string>; // values may contain {question}
  status: string; // dot-path in the response
  /** The system's own status words mapped to ours; anything not listed is an error, never silently "not in the documents". Default: answered, not_in_documents, handoff as they are. */
  statusMap?: Record<string, Status>;
  answerText: string;
  /** dot-path to an array of { doc_id, page, quote } (omit if the system cites whole files: score 2 is then "not scored") */
  citations?: string;
  retrieved?: string;
  headers?: Record<string, string>;
};

export const DEMO_MAPPING: Mapping = { askPath: "/api/ask", body: { question: "{question}" }, status: "status", answerText: "answer", citations: "citations", retrieved: "retrieved" };

const dig = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);

export class HttpTarget implements Target {
  private baseUrl: string;
  private harnessKey: string;
  private mapping?: Mapping;
  constructor(baseUrl: string, harnessKey: string, mapping?: Mapping) { this.baseUrl = baseUrl; this.harnessKey = harnessKey; this.mapping = mapping; }
  private headers(): Record<string, string> {
    return { "content-type": "application/json", authorization: `Bearer ${this.harnessKey}`, ...(this.mapping?.headers ?? {}) };
  }
  async ask(question: string): Promise<AskResponse> {
    const started = Date.now();
    const path = this.mapping?.askPath ?? "/api/ask";
    const body = this.mapping ? Object.fromEntries(Object.entries(this.mapping.body).map(([k, v]) => [k, v.replace("{question}", () => question)])) : { question };
    const res = await fetch(new URL(path, this.baseUrl), { method: "POST", headers: this.headers(), body: JSON.stringify(body) });
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 503 && /"paused"\s*:\s*true/.test(text)) throw new TargetPaused(`target is paused: ${text.slice(0, 200)}`);
      throw new Error(`target answered HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const json: unknown = await res.json();
    if (!this.mapping) return json as AskResponse; // the demo's own shape
    const word = String(dig(json, this.mapping.status));
    const status = this.mapping.statusMap?.[word] ?? (word === "answered" || word === "not_in_documents" || word === "handoff" ? word : undefined);
    if (status === undefined) throw new Error(`target returned the status "${word.slice(0, 40)}", which the mapping does not list`);
    const cites = (this.mapping.citations ? (dig(json, this.mapping.citations) as { doc_id: number; page: number; quote: string }[] | undefined) : undefined) ?? [];
    return {
      request_id: "", status,
      parts: [{ text: String(dig(json, this.mapping.answerText) ?? ""), citations: cites.map((c, i) => ({ chunk_id: `X${i}`, doc_id: c.doc_id, page: c.page, quote: c.quote, verified: true })) }],
      pages_reported: this.mapping.citations !== undefined, model: "external", usage: { inputTokens: 0, outputTokens: 0 }, neurons: 0, latency_ms: Date.now() - started,
    };
  }
  async log(requestId: string): Promise<LogRow | null | undefined> {
    if (this.mapping) return undefined;
    const res = await fetch(new URL(`/api/log/${encodeURIComponent(requestId)}`, this.baseUrl), { headers: this.headers() });
    return res.ok ? ((await res.json()) as LogRow) : null;
  }
}

export function targetFromEnv(env: Record<string, string | undefined> = process.env): Target {
  const base = env.TARGET_URL ?? "http://127.0.0.1:8788";
  // The working model (SPEC 7.4, D-63): Claude Code on this Mac, given the demo's own retrieval and prompt. Eval only.
  if (env.TARGET_MODEL === "claude-code") return new ClaudeCodeTarget({ baseUrl: base, harnessKey: env.HARNESS_KEY ?? "dev-harness-key", model: env.CLAUDE_MODEL ?? "sonnet", effort: env.CLAUDE_EFFORT || undefined });
  return new HttpTarget(base, env.HARNESS_KEY ?? "dev-harness-key");
}
