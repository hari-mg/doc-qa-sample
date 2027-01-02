import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runDailyCheck } from "../../scripts/daily-check.ts";

// The check's logic against a small stand-in for the demo (the real Worker is exercised in test/worker; this proves what the check does with each reply).
let server: Server;
let base = "";
let behaviour: { quote: string; seniors: string; person: string; purge: number; state: string; byWords?: boolean; failure?: object } = { quote: "ok", seniors: "ok", person: "ok", purge: 200, state: "ok" };
const posted: { path: string; body: unknown; auth: string | undefined }[] = [];
const cite = { doc_id: 1, page: 3, verified: true };
beforeAll(async () => {
  server = createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      const body = b ? JSON.parse(b) : undefined;
      posted.push({ path: req.url!, body, auth: req.headers.authorization });
      if (req.url === "/api/ask") {
        const q = body.question as string;
        if (q.startsWith("How long")) return res.end(JSON.stringify(behaviour.quote === "ok" ? { status: "answered", parts: [{ text: "A quote is valid for 30 days.", citations: [cite] }] } : behaviour.quote === "unverified" ? { status: "answered", parts: [{ text: "30 days", citations: [{ ...cite, verified: false }] }] } : behaviour.quote === "paused" ? (res.statusCode = 503, { paused: true, message: "paused" }) : { status: "not_in_documents", parts: [] }));
        if (q.includes("seniors")) return res.end(JSON.stringify({ status: behaviour.seniors === "ok" ? "not_in_documents" : "answered", parts: [] }));
        return res.end(JSON.stringify({ status: behaviour.person === "ok" ? "handoff" : "not_in_documents", parts: [], ...(behaviour.byWords ? { by_words: true } : {}) }));
      }
      if (req.url === "/api/status") return res.end(JSON.stringify({ state: behaviour.state, ...(behaviour.failure ? { last_failure: behaviour.failure } : {}) }));
      if (req.url === "/api/admin/purge") { res.statusCode = behaviour.purge; return res.end(JSON.stringify({ answerLog: 0, handOffs: 0 })); }
      res.end(JSON.stringify({ saved: true }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => { behaviour = { quote: "ok", seniors: "ok", person: "ok", purge: 200, state: "ok" }; posted.length = 0; });

describe("daily check run", () => {
  it("passes when all three answers are right, runs the clean-up and posts ok:true, always with the harness key", async () => {
    const out = await runDailyCheck(base, "k", fetch, new Date("2026-12-14T04:17:00Z"));
    expect(out).toMatchObject({ ok: true, problems: [], state: "ok" });
    expect(posted.map((p) => p.path)).toEqual(["/api/ask", "/api/ask", "/api/ask", "/api/status", "/api/admin/purge", "/api/check-result"]);
    expect(posted.every((p) => p.auth === "Bearer k")).toBe(true);
    expect(posted.at(-1)!.body).toEqual({ ok: true, at: "2026-12-14T04:17:00.000Z" });
    expect(posted.filter((p) => p.path === "/api/ask").every((p) => (p.body as { daily_check: boolean }).daily_check)).toBe(true);
  });
  it("what went wrong at Claude since the last check is in the log, with its number to ask about; an older one is not", async () => {
    behaviour.failure = { kind: "key", http: 401, type: "authentication_error", request_id: "req_1", at: "2026-12-14T01:00:00.000Z" };
    const out = await runDailyCheck(base, "k", fetch, new Date("2026-12-14T04:17:00Z"));
    expect(out).toMatchObject({ ok: true, notes: ["the last failure at the answer model: key, HTTP 401, authentication_error, request req_1, at 2026-12-14T01:00:00.000Z"] });
    expect((await runDailyCheck(base, "k", fetch, new Date("2026-12-16T04:17:00Z"))).notes).toBeUndefined();
  });
  it("a search by words alone passes and is noted: visitors get answers, and the run's log says why they may be less complete", async () => {
    behaviour.byWords = true;
    const out = await runDailyCheck(base, "k");
    expect(out).toMatchObject({ ok: true, problems: [] });
    expect(out.notes).toEqual([expect.stringMatching(/talk to a person.*by words alone/)]);
    behaviour.byWords = false;
    expect((await runDailyCheck(base, "k")).notes).toBeUndefined();
  });
  it.each([
    ["a wrong status for the answerable question", { quote: "refuses" }, /returned not_in_documents, expected answered/],
    ["an unverified citation", { quote: "unverified" }, /no verified citation/],
    ["an answer where a refusal is right", { seniors: "bad" }, /returned answered, expected not_in_documents/],
    ["no hand-off", { person: "bad" }, /expected handoff/],
    ["a paused demo", { quote: "paused" }, /HTTP 503 \(paused\)/],
    ["a clean-up that fails", { purge: 500 }, /clean-up answered HTTP 500/],
    ["a demo running on its standby model (GitHub only emails a failed run)", { state: "standby" }, /standby model/],
    ["a demo paused for the day", { state: "paused" }, /is paused/],
  ])("fails on %s, and still posts ok:false so the status line shows it", async (_name, change, message) => {
    behaviour = { ...behaviour, ...change };
    const out = await runDailyCheck(base, "k");
    expect(out.ok).toBe(false);
    expect(out.problems.join(" ")).toMatch(message);
    expect(posted.at(-1)).toMatchObject({ path: "/api/check-result", body: { ok: false } });
  });
  it("fails when the demo cannot be reached at all", async () => {
    const out = await runDailyCheck("http://127.0.0.1:1", "k");
    expect(out.ok).toBe(false);
    expect(out.problems.length).toBeGreaterThan(0);
  });
});
