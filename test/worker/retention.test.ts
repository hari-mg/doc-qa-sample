import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { purgeExpired } from "../../src/retention.ts";
import { call, expectBuilt, makeDeps, resetDb } from "./helpers.ts";

// SPEC 10.4: questions and hand-offs are kept 30 days, then the clean-up deletes them. There is no cron: the GitHub daily check calls POST /api/admin/purge.
beforeEach(resetDb);
const NOW = new Date("2026-12-14T03:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

describe("30-day clean-up", () => {
  it("deletes rows older than 30 days from the answer log and hand-offs, and keeps newer ones", async () => {
    for (const [id, age] of [["old", 31], ["edge", 29], ["exact", 30], ["new", 1]] as const) {
      await env.DB.prepare("INSERT INTO answer_log VALUES (?, ?, 'visitor', 'q', 'answered', '[]', '[]', 1, 1, 1, 'm', 1)").bind(id, daysAgo(age)).run();
      await env.DB.prepare("INSERT INTO hand_offs VALUES (?, 's', ?, 'asked', '[]', '[]')").bind(id, daysAgo(age)).run();
    }
    const r = await purgeExpired(env.DB, NOW);
    expect(r).toEqual({ answerLog: 1, handOffs: 1 });
    const left = (await env.DB.prepare("SELECT request_id FROM answer_log ORDER BY request_id").all<{ request_id: string }>()).results.map((x) => x.request_id);
    expect(left).toEqual(["edge", "exact", "new"]) // exactly 30 days old is not "older than 30 days";
  });
  it("is safe to run twice and on empty tables", async () => {
    expect(await purgeExpired(env.DB, NOW)).toEqual({ answerLog: 0, handOffs: 0 });
    expect(await purgeExpired(env.DB, NOW)).toEqual({ answerLog: 0, handOffs: 0 });
  });
  it("keeps daily counters and test runs (they hold no personal data)", async () => {
    await env.DB.prepare("INSERT INTO daily_counters VALUES ('2026-10-01', 'demo', 5, 1)").run();
    await purgeExpired(env.DB, NOW);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_counters").first<{ n: number }>())!.n).toBe(1);
  });
});

describe("the admin clean-up call (SPEC 10.1: no cron; the daily check calls it)", () => {
  it("is refused without the harness key and deletes nothing", async () => {
    await env.DB.prepare("INSERT INTO answer_log VALUES ('old', ?, 'visitor', 'q', 'answered', '[]', '[]', 1, 1, 1, 'm', 1)").bind(daysAgo(40)).run();
    const r = await call(await makeDeps(), "POST", "/api/admin/purge");
    expectBuilt(r);
    expect(r.status).toBe(401);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM answer_log").first<{ n: number }>())!.n).toBe(1);
  });
  it("with the harness key deletes rows older than 30 days and reports how many", async () => {
    for (const [id, age] of [["old", 40], ["new", 2]] as const) {
      await env.DB.prepare("INSERT INTO answer_log VALUES (?, ?, 'visitor', 'q', 'answered', '[]', '[]', 1, 1, 1, 'm', 1)").bind(id, daysAgo(age)).run();
      await env.DB.prepare("INSERT INTO hand_offs VALUES (?, 's', ?, 'asked', '[]', '[]')").bind(id, daysAgo(age)).run();
    }
    const r = await call(await makeDeps({ now: () => NOW }), "POST", "/api/admin/purge", { harness: true });
    expectBuilt(r);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ answerLog: 1, handOffs: 1 });
  });
  it("writes nothing when there is nothing to delete (the account's write allowance is shared)", async () => {
    await env.DB.prepare("INSERT INTO answer_log VALUES ('new', ?, 'visitor', 'q', 'answered', '[]', '[]', 1, 1, 1, 'm', 1)").bind(daysAgo(1)).run();
    const deps = await makeDeps({ now: () => NOW }); // indexing writes the page tables, so it comes before the count
    const before = (await env.DB.prepare("SELECT total_changes() AS n").first<{ n: number }>())!.n;
    const r = await call(deps, "POST", "/api/admin/purge", { harness: true });
    expectBuilt(r);
    expect(await r.json()).toEqual({ answerLog: 0, handOffs: 0 });
    expect((await env.DB.prepare("SELECT total_changes() AS n").first<{ n: number }>())!.n).toBe(before);
  });
});

describe("clean-up of per-session and per-visitor rows (audit, batch 2)", () => {
  it("deletes session miss counters and visitor-day rows older than 30 days, keeps newer ones and the status keys, and returns the same two counts", async () => {
    await env.DB.prepare("INSERT INTO service_state VALUES ('miss:old-session', '{}', ?)").bind(daysAgo(40)).run();
    await env.DB.prepare("INSERT INTO service_state VALUES ('miss:new-session', '{}', ?)").bind(daysAgo(2)).run();
    await env.DB.prepare("INSERT INTO service_state VALUES ('standby_since', '2026-10-01', ?)").bind(daysAgo(40)).run();
    await env.DB.prepare("INSERT INTO visitor_days VALUES ('2026-10-01', 'h1', 3)").run();
    await env.DB.prepare("INSERT INTO visitor_days VALUES ('2026-12-13', 'h2', 1)").run();
    expect(await purgeExpired(env.DB, NOW)).toEqual({ answerLog: 0, handOffs: 0 });
    expect((await env.DB.prepare("SELECT key FROM service_state ORDER BY key").all<{ key: string }>()).results.map((r) => r.key)).toEqual(["miss:new-session", "standby_since"]);
    expect((await env.DB.prepare("SELECT visitor_hash FROM visitor_days").all<{ visitor_hash: string }>()).results.map((r) => r.visitor_hash)).toEqual(["h2"]);
  });
});
