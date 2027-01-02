// The daily check: three fixed questions through the live API, the status endpoint, the 30-day clean-up,
// then the result posted back to the Worker for the sidebar's status line. A failed check exits 1, so GitHub emails the owner.
// Usage: DEMO_URL=... HARNESS_KEY=... node scripts/daily-check.ts [--fail-on-purpose]
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

type Reply = { status?: string; parts?: { text: string; citations: { doc_id: number; page: number; verified: boolean }[] }[]; paused?: boolean; message?: string; by_words?: boolean };

const QUESTIONS = [
  { question: "How long is a quote valid?", expect: "answered", mustSay: /30/, mustCite: { doc_id: 1, page: 3 } },
  { question: "Do you offer a seniors' discount?", expect: "not_in_documents" },
  { question: "I want to talk to a person.", expect: "handoff" },
] as const;

export type CheckOutcome = { ok: boolean; problems: string[]; /** Worth reading, not a failure. */ notes?: string[]; state: string };

export async function runDailyCheck(base: string, key: string, fetcher: typeof fetch = fetch, at = new Date()): Promise<CheckOutcome> {
  const headers = { "content-type": "application/json", authorization: `Bearer ${key}` };
  const call = (path: string, init: RequestInit = {}) => fetcher(new URL(path, base), { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const problems: string[] = [], notes: string[] = [];
  for (const q of QUESTIONS) {
    try {
      const res = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: q.question, live: true, daily_check: true, session_id: "daily-check" }) });
      const body = (await res.json().catch(() => ({}))) as Reply;
      if (!res.ok) { problems.push(`"${q.question}" got HTTP ${res.status}${body.paused ? " (paused)" : ""}: ${String(body.message ?? "").slice(0, 120)}`); continue; }
      if (body.by_words) notes.push(`"${q.question}" was searched by words alone: a search model failed or Cloudflare's daily allowance is used up`);
      if (body.status !== q.expect) { problems.push(`"${q.question}" returned ${body.status}, expected ${q.expect}`); continue; }
      if (q.expect === "answered") {
        const cites = (body.parts ?? []).flatMap((p) => p.citations);
        const mustCite = "mustCite" in q ? q.mustCite : undefined;
        if (!cites.length || !cites.every((c) => c.verified)) problems.push(`"${q.question}" has no verified citation`);
        else if (mustCite && !cites.some((c) => c.doc_id === mustCite.doc_id && c.page === mustCite.page)) problems.push(`"${q.question}" does not cite document ${mustCite.doc_id} page ${mustCite.page}`);
        if ("mustSay" in q && !q.mustSay.test((body.parts ?? []).map((p) => p.text).join(" "))) problems.push(`"${q.question}" does not state the expected fact`);
      }
    } catch (e) { problems.push(`"${q.question}" failed: ${e instanceof Error ? e.message : String(e)}`); }
  }
  let state = "unknown";
  try {
    const s = (await (await call("/api/status")).json()) as { state?: string; last_failure?: { kind: string; http?: number; type?: string; request_id?: string; at: string } }, f = s.last_failure;
    state = s.state ?? "unknown";
    if (f && at.getTime() - Date.parse(f.at) < 25 * 3_600_000) notes.push(`the last failure at the answer model: ${[f.kind, f.http && `HTTP ${f.http}`, f.type, f.request_id && `request ${f.request_id}`, `at ${f.at}`].filter(Boolean).join(", ")}`);
  } catch (e) { problems.push(`status endpoint failed: ${e instanceof Error ? e.message : String(e)}`); }
  // GitHub emails only a failed run, so a demo running on its standby model or paused for the day fails the check.
  if (state === "standby") problems.push("the demo is running on its standby model: the main model is gone or failing");
  if (state === "paused") problems.push("the demo is paused (the day's questions, the search allowance or the money is used up, or the answer model cannot be asked: the log's note says which)");
  try { const r = await call("/api/admin/purge", { method: "POST" }); if (!r.ok) problems.push(`clean-up answered HTTP ${r.status}`); } catch (e) { problems.push(`clean-up failed: ${e instanceof Error ? e.message : String(e)}`); }
  const outcome: CheckOutcome = { ok: problems.length === 0, problems, state, ...(notes.length ? { notes } : {}) };
  try { await call("/api/check-result", { method: "POST", body: JSON.stringify({ ok: outcome.ok, at: at.toISOString() }) }); } catch (e) { outcome.ok = false; problems.push(`could not post the result: ${e instanceof Error ? e.message : String(e)}`); }
  return outcome;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) { // also in a folder with a space in its name, or behind a link
  if (process.argv.includes("--fail-on-purpose")) { console.error("Deliberate failure: this run was started by hand to prove GitHub's failure email arrives."); process.exit(1); }
  const base = process.env.DEMO_URL, key = process.env.HARNESS_KEY;
  if (!base || !key) { console.error("DEMO_URL and HARNESS_KEY must be set (Actions secrets)."); process.exit(2); }
  const out = await runDailyCheck(base, key);
  console.log(out.ok ? `Daily check passed. Demo state: ${out.state}.` : `Daily check FAILED (demo state: ${out.state}):\n- ${out.problems.join("\n- ")}`);
  for (const n of out.notes ?? []) console.log(`Note: ${n}`);
  process.exit(out.ok ? 0 : 1);
}
