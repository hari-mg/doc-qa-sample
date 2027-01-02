// When live questions rest, and when they come back by themselves (audit of 31 Dec: A4, A5, E2, E5). One row in `service_state` says that the answer model cannot be asked, why, and until when.
// The first one who comes after that time tries again: a visitor's question, or the page asking for the status, which then puts one short test question itself. So a raised limit or a new key
// opens the box within minutes, and nobody meets an open box that turns them away.
import { BadOutput, failureOf, type Failure } from "./errors.ts";

/** Out of money, a wrong key, a model that is gone or a request it does not take: tried again every quarter of an hour. A call that is refused costs nothing. */
const LOOK_AGAIN_MS = 15 * 60_000;
/** Overloaded, down or too slow: three questions in a row, then five minutes, then twice as long each time, up to an hour. */
const IN_A_ROW = 3, FIRST_REST_MS = 5 * 60_000, LONGEST_REST_MS = 60 * 60_000;

export type Trouble = { kind: Failure["kind"]; /** Nobody is asked before this. Empty while failures are only being counted. */ until: string; since: string; /** Failures in a row, or rests in a row. */ count: number; rests: number; /** The day the supplier named, for money. */ back_at: string | null };
const KEY = "trouble";
export const TROUBLE_KEYS = [KEY, "last_failure"];
const PASSING: Failure["kind"][] = ["busy", "down", "slow"];

export const troubleIn = (st: Map<string, string>): Trouble | null => JSON.parse(st.get(KEY) ?? "null") as Trouble | null;
export const isResting = (t: Trouble | null, now: Date): boolean => t !== null && t.until > now.toISOString();
/** Its rest is over and nobody has tried since. */
export const isDue = (t: Trouble | null, now: Date): boolean => t !== null && t.until !== "" && t.until <= now.toISOString();

const save = (db: D1Database, key: string, value: unknown, now: Date) => db.prepare("INSERT INTO service_state (key, value, updated_utc) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_utc = excluded.updated_utc").bind(key, JSON.stringify(value), now.toISOString());
/** What went wrong last, kept for the owner: the kind, the service's own code and its request number. */
export const keepFailure = (db: D1Database, f: Failure, now: Date) => save(db, "last_failure", { ...f, at: now.toISOString() }, now);
export const troubleOver = (db: D1Database) => db.prepare(`DELETE FROM service_state WHERE key = '${KEY}'`);

const later = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();
function next(before: Trouble | null, f: Failure, backAt: string | null, now: Date): Trouble {
  const passing = PASSING.includes(f.kind), same = before !== null && PASSING.includes(before.kind) === passing ? before : null, since = same?.since ?? now.toISOString();
  if (!passing) return { kind: f.kind, until: later(now, LOOK_AGAIN_MS), since, count: 1, rests: 0, back_at: backAt };
  const count = (same?.count ?? 0) + 1, rests = same?.rests ?? 0;
  if (count < IN_A_ROW) return { kind: f.kind, until: "", since, count, rests, back_at: null };
  return { kind: f.kind, until: later(now, Math.min(LONGEST_REST_MS, FIRST_REST_MS * 2 ** rests)), since, count, rests: rests + 1, back_at: null };
}

export type Tried = { ok: true } | { ok: false; failure: Failure; backAt?: string | null };
/** Puts a short question to the model. A reply that cannot be used is still a reply. */
export async function tryOnce(ask: () => Promise<unknown>): Promise<Tried> {
  try { await ask(); return { ok: true }; } catch (e) {
    if (e instanceof BadOutput) return { ok: true };
    return { ok: false, failure: failureOf(e), backAt: (e as { backAt?: string } | null)?.backAt };
  }
}

/**
 * A question got no answer. One question can fail for a reason of its own (a text the service does not take, one very long answer), so before the box rests for everyone on such a reason, a short
 * test question must fail as well. Returns the trouble when live questions rest from now on.
 */
export async function afterFailure(db: D1Database, before: Trouble | null, f: Failure, backAt: string | null, now: Date, probe: () => Promise<Tried>): Promise<Trouble | null> {
  if (f.kind === "refusal" || f.kind === "reply") return null; // the service answered; it is this question
  let t = next(before, f, backAt, now);
  if (t.until !== "" && f.kind !== "money" && f.kind !== "key" && f.kind !== "model") {
    const tried = await probe();
    if (tried.ok) { await troubleOver(db).run(); return null; }
    if (!PASSING.includes(tried.failure.kind)) t = next(null, tried.failure, tried.backAt ?? null, now);
  }
  await save(db, KEY, t, now).run();
  return t.until === "" ? null : t;
}

/** The rest is over: whoever comes first tries, everyone else still sees it resting. Returns what holds after that. */
export async function lookAgain(db: D1Database, t: Trouble, now: Date, probe: () => Promise<Tried>): Promise<Trouble | null> {
  const claimed: Trouble = { ...t, until: later(now, LOOK_AGAIN_MS) };
  const r = await db.prepare(`UPDATE service_state SET value = ?1, updated_utc = ?2 WHERE key = '${KEY}' AND value = ?3`).bind(JSON.stringify(claimed), now.toISOString(), JSON.stringify(t)).run();
  if ((r.meta.changes ?? 0) === 0) return claimed;
  const tried = await probe();
  if (tried.ok) { await troubleOver(db).run(); return null; }
  const more = next({ ...t, count: IN_A_ROW }, tried.failure, tried.backAt ?? t.back_at, now);
  await db.batch([save(db, KEY, more, now), keepFailure(db, tried.failure, now)]);
  return more;
}
