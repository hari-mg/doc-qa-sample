// A release run that remembers what it has finished (SPEC 7.3 and 9): 40 held-out questions, 3 runs each, can take two or more
// UTC days when the shared Neuron pool is low. Finished (question, run) pairs go in a ledger file; a pause stops the run; the next
// run asks only what is missing. The ledger is the shape make-report.ts already reads, through toPromptfooShape.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { runCase } from "./run-case.ts";
import type { RunScore } from "./scoring.ts";
import type { Target } from "./target.ts";
import type { AskResponse, Split, TestCase } from "./types.ts";

export type LedgerMeta = { split: Split; runs_per_question: number; dataset_version: string; prompt_version: string; model: string; git_commit: string; started_at: string };
export type LedgerRow = { case_id: string; run: number; case: string; score: RunScore; response: AskResponse | null; at: string };
export type Ledger = { meta: LedgerMeta; rows: LedgerRow[] };
export interface LedgerStore { load(): Ledger | null; save(ledger: Ledger): void }
export type RunOne = (target: Target, c: TestCase) => Promise<{ score: RunScore; response: AskResponse | null }>;
export type ResumeOptions = {
  cases: TestCase[]; repeats: number; target: Target; store: LedgerStore; meta: Omit<LedgerMeta, "started_at">;
  concurrency?: number; retryErrors?: boolean; fresh?: boolean; run?: RunOne; now?: () => string;
};
export type ResumeResult = { status: "complete" | "paused"; total: number; finished: number; left: number; asked: number; reason?: string };

/** One JSON file, written whole to a temporary name and renamed, so a crash never leaves half a ledger. */
export class FileStore implements LedgerStore {
  readonly path: string;
  constructor(path: string) { this.path = path; }
  load(): Ledger | null {
    if (!existsSync(this.path)) return null;
    let v: unknown;
    try { v = JSON.parse(readFileSync(this.path, "utf8")); } catch { throw new Error(`the ledger file ${this.path} is not valid JSON; it holds finished runs, so it is not replaced with an empty one: fix or move it`); }
    const l = v as Partial<Ledger>;
    if (!l || typeof l !== "object" || !l.meta || !Array.isArray(l.rows)) throw new Error(`the ledger file ${this.path} has no meta and rows: fix or move it`);
    return l as Ledger;
  }
  save(ledger: Ledger): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(ledger));
    renameSync(tmp, this.path);
  }
}

/** What differs between the saved ledger and this run's settings (the start time and the commit are ignored: notes change between days). */
export function metaMismatch(existing: LedgerMeta, wanted: Omit<LedgerMeta, "started_at">): string[] {
  const keys = ["split", "runs_per_question", "dataset_version", "model", "prompt_version"] as const;
  return keys.filter((k) => existing[k] !== wanted[k]).map((k) => `${k}: saved ${JSON.stringify(existing[k])}, this run ${JSON.stringify(wanted[k])}`);
}

export async function runResumable(o: ResumeOptions): Promise<ResumeResult> {
  const now = o.now ?? (() => new Date().toISOString());
  const run: RunOne = o.run ?? runCase;
  let ledger = o.store.load();
  if (ledger && !o.fresh) {
    const bad = metaMismatch(ledger.meta, o.meta);
    if (bad.length) throw new Error(`the saved ledger does not match this run (${bad.join("; ")}); use --fresh to start over, or restore the settings`);
  }
  if (!ledger || o.fresh) ledger = { meta: { ...o.meta, started_at: now() }, rows: [] };
  const order = new Map(o.cases.map((c, i) => [c.id, i]));
  const key = (id: string, n: number) => `${id}#${n}`;
  const rows = new Map(ledger.rows.filter((r) => order.has(r.case_id) && r.run <= o.repeats).map((r) => [key(r.case_id, r.run), r]));
  const save = () => {
    ledger!.rows = [...rows.values()].sort((a, b) => a.run - b.run || order.get(a.case_id)! - order.get(b.case_id)!);
    o.store.save(ledger!);
  };
  const queue: { c: TestCase; n: number }[] = [];
  for (let n = 1; n <= o.repeats; n++) for (const c of o.cases) {
    const have = rows.get(key(c.id, n));
    if (!have || (o.retryErrors && have.score.error)) queue.push({ c, n });
  }
  const total = o.cases.length * o.repeats;
  let asked = 0, reason: string | undefined, next = 0;
  const worker = async () => {
    while (reason === undefined && next < queue.length) {
      const { c, n } = queue[next++]!;
      asked++;
      const { score, response } = await run(o.target, c);
      if (score.paused) { reason ??= score.error ?? "the target is paused"; return; }
      rows.set(key(c.id, n), { case_id: c.id, run: n, case: JSON.stringify(c), score, response, at: now() });
      save();
    }
  };
  save();
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 1) }, worker));
  const finished = rows.size;
  return { status: reason === undefined && finished === total ? "complete" : "paused", total, finished, left: total - finished, asked, ...(reason === undefined ? {} : { reason }) };
}

/** The ledger in the shape scripts/make-report.ts already reads (promptfoo's results JSON). */
export function toPromptfooShape(l: Ledger): { results: { results: { vars: { case: string }; response: { output: string }; error?: string }[] } } {
  return { results: { results: l.rows.map((r) => ({ vars: { case: r.case }, response: { output: JSON.stringify({ score: r.score, response: r.response }) }, ...(r.score.error ? { error: r.score.error } : {}) })) } };
}
