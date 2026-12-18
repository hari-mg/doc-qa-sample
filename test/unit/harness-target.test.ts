import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HttpTarget, TargetPaused } from "../../harness/target.ts";
import { scoreRun } from "../../harness/scoring.ts";
import { loadCases } from "../../harness/dataset.ts";
import { runCase } from "../../harness/run-case.ts";
import { loadCorpus } from "../../harness/corpus.ts";

// SPEC 7.5: the same harness audits someone else's system through a config block. Two shapes of foreign system.
let server: Server;
let base = "";
const seen: { auth?: string; body?: unknown }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      seen.push({ auth: req.headers.authorization, body: b ? JSON.parse(b) : undefined });
      res.setHeader("content-type", "application/json");
      if (req.url === "/their/chat") return res.end(JSON.stringify({ result: { verdict: "answered", reply: "A standard call-out is $89.", sources: [{ doc_id: 5, page: 1, quote: "Standard call-out" }] } }));
      if (req.url === "/api/ask" && req.headers.authorization === "Bearer paused") { res.statusCode = 503; return res.end(JSON.stringify({ paused: true, reason: "pool_low", message: "Live questions are paused for today." })); }
      if (req.url === "/api/ask" && req.headers.authorization === "Bearer broken") { res.statusCode = 503; return res.end(JSON.stringify({ error: "overloaded" })); }
      if (req.url === "/their/odd") return res.end(JSON.stringify({ result: { verdict: "internal error", reply: "" } }));
      if (req.url === "/their/words") return res.end(JSON.stringify({ result: { verdict: "declined", reply: "No." } }));
      if (req.url === "/their/files") return res.end(JSON.stringify({ result: { verdict: "answered", reply: "A standard call-out is $89." } }));
      res.statusCode = 404; res.end("{}");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

describe("harness pointed at another system", () => {
  it("maps their response to ours and scores all three of: answer, source, status", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/chat", body: { prompt: "{question}" }, status: "result.verdict", answerText: "result.reply", citations: "result.sources" });
    const c = loadCases("dev").find((x) => x.id === "D01")!;
    const corpus = await loadCorpus();
    const r = await t.ask(c.question);
    expect(seen.at(-1)).toMatchObject({ auth: "Bearer k", body: { prompt: c.question } });
    const s = scoreRun(c, r, corpus.pages);
    expect(s).toMatchObject({ correct_answer: true, correct_source: true, correct_status: true, pass: true });
  });
  it("a system that cites whole files, not pages, gets score 2 'not scored' (null) and can still pass", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/files", body: { prompt: "{question}" }, status: "result.verdict", answerText: "result.reply" });
    const c = loadCases("dev").find((x) => x.id === "D01")!;
    const s = scoreRun(c, await t.ask(c.question), (await loadCorpus()).pages);
    expect(s.correct_source).toBeNull();
    expect(s.pass).toBe(true);
  });
  it("an HTTP error from the target is an error, never a pass", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/missing", body: {}, status: "x", answerText: "y" });
    await expect(t.ask("q")).rejects.toThrow(/404/);
  });
  it("a status the mapping does not list is an error, so a broken system cannot pass the decline questions", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/odd", body: { prompt: "{question}" }, status: "result.verdict", answerText: "result.reply" });
    await expect(t.ask("q")).rejects.toThrow(/internal error/);
  });
  it("a statusMap translates their words into ours", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/words", body: { prompt: "{question}" }, status: "result.verdict", statusMap: { declined: "not_in_documents" }, answerText: "result.reply" });
    expect((await t.ask("q")).status).toBe("not_in_documents");
  });
  it("a question containing $& or $' reaches the target unchanged", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/files", body: { prompt: "{question}" }, status: "result.verdict", answerText: "result.reply" });
    await t.ask("Cost is $& or $' today?");
    expect(seen.at(-1)).toMatchObject({ body: { prompt: "Cost is $& or $' today?" } });
  });
  it("a foreign system has no log to read, so the log mark is 'not checked' (undefined), not failed", async () => {
    const t = new HttpTarget(base, "k", { askPath: "/their/files", body: {}, status: "result.verdict", answerText: "result.reply" });
    expect(await t.log("x")).toBeUndefined();
  });
  it("a marked 503 'paused' is TargetPaused; any other 503 is an ordinary error", async () => {
    await expect(new HttpTarget(base, "paused").ask("q")).rejects.toBeInstanceOf(TargetPaused);
    const err = await new HttpTarget(base, "broken").ask("q").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(TargetPaused);
  });
  it("runCase turns a paused target into a paused run, not a failed question", async () => {
    const { score } = await runCase(new HttpTarget(base, "paused"), loadCases("dev")[0]!);
    expect(score.paused).toBe(true);
    expect(score.pass).toBe(false);
  });
});
