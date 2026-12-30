// The 30-day clean-up: answer log and hand-offs older than 30 days are deleted (SPEC 10.4, 10.1). Called once a day: by the daily check through POST /api/admin/purge, or by the timer in src/index.ts.

/** Deletes rows older than `days` (exactly `days` old is kept). Reads first and writes nothing when there is nothing to delete (SPEC 9, check before write). */
export async function purgeExpired(db: D1Database, now: Date, days = 30): Promise<{ answerLog: number; handOffs: number }> {
  const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
  const count = async (table: string, col: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} < ?`).bind(cutoff).first<{ n: number }>())!.n;
  const cutoffDay = cutoff.slice(0, 10);
  const [answerLog, handOffs] = [await count("answer_log", "time_utc"), await count("hand_offs", "time_utc")];
  const misses = (await db.prepare("SELECT COUNT(*) AS n FROM service_state WHERE (key LIKE 'miss:%' OR key LIKE 'last:%') AND updated_utc < ?").bind(cutoff).first<{ n: number }>())!.n;
  const oldDays = (await db.prepare("SELECT COUNT(*) AS n FROM visitor_days WHERE day_utc < ?").bind(cutoffDay).first<{ n: number }>())!.n;
  const stale: D1PreparedStatement[] = [];
  if (answerLog > 0) stale.push(db.prepare("DELETE FROM answer_log WHERE time_utc < ?").bind(cutoff));
  if (handOffs > 0) stale.push(db.prepare("DELETE FROM hand_offs WHERE time_utc < ?").bind(cutoff));
  // Per-session miss counters and the last exchange live in service_state and hold a session's last questions: they expire with the rest. Status keys are not session data and are refreshed daily.
  if (misses > 0) stale.push(db.prepare("DELETE FROM service_state WHERE (key LIKE 'miss:%' OR key LIKE 'last:%') AND updated_utc < ?").bind(cutoff));
  // Visitor-day rows hold a keyed hash that changes every day, not personal data, but they would grow forever.
  if (oldDays > 0) stale.push(db.prepare("DELETE FROM visitor_days WHERE day_utc < ?").bind(cutoffDay));
  if (stale.length > 0) await db.batch(stale);
  return { answerLog, handOffs };
}
