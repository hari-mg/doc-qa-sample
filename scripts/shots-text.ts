// Usage: node scripts/shots-text.ts <out-dir>
// Produces the text behind the screenshots for the features that are not screens (SPEC 14, D-59): each file is REAL output of this repo's own code,
// captured now: the command that loads documents, the webhook hand-off arriving at a local receiver, the model interface file, the harness target mapping.
import { createServer } from "node:http";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createOutlets, type HandOffCard } from "../src/handoff.ts";
import { textHash } from "../src/documents.ts";
import { loadFolder } from "./load-documents.ts";

const out = process.argv[2] ?? "docs/shots-text";
mkdirSync(out, { recursive: true });
/** The pictures show the files' own lines without our notes to ourselves: section numbers of the spec mean nothing to a reader. */
const forReader = (text: string) => text.replace(/ ?\(SPEC[^)]*\)/g, "");
const save = (name: string, text: string) => writeFileSync(`${out}/${name}.txt`, forReader(text.endsWith("\n") ? text : text + "\n"));

// 1. Loading a folder of PDFs with one command, then again after one file changed, one was taken out and one was new: the command's own output.
// The app it talks to is a small stand-in here, so that a picture never changes a running copy's documents; the real one is tested in test/worker/documents.test.ts.
const root = mkdtempSync(".wrangler/shots-docs-"), folder = `${root}/our-documents`, said: string[][] = [];
try {
  for (const d of ["public/docs", "config", "our-documents"]) mkdirSync(`${root}/${d}`, { recursive: true });
  for (const f of ["public/index.html", "config/company.json"]) cpSync(f, `${root}/${f}`);
  for (const f of readdirSync("public/docs").filter((x) => x.endsWith(".pdf") && !x.startsWith("price-list"))) cpSync(`public/docs/${f}`, `${folder}/${f}`);
  cpSync("public/docs/manifest.json", `${folder}/manifest.json`);
  const held = new Map<number, string[]>();
  const app = (async (url: URL, init: RequestInit) => {
    const id = Number(/(\d+)$/.exec(url.pathname)?.[1]);
    if (init.method === "PUT") held.set(id, (JSON.parse(String(init.body)) as { pages: string[] }).pages); else if (init.method === "DELETE") held.delete(id);
    return Response.json({ documents: await Promise.all([...held].map(async ([doc_id, pages]) => ({ doc_id, pages: pages.length, hash: await textHash(pages) }))) });
  }) as unknown as typeof fetch;
  const load = async () => { said.push([]); await loadFolder({ from: folder, to: "http://stand-in.local", key: "k", root, fetcher: app, say: (l) => { if (!l.startsWith("NOTE")) said.at(-1)!.push(l); } }); };
  await load();
  cpSync("public/docs/price-list-2026.pdf", `${folder}/price-list-2026.pdf`); rmSync(`${folder}/warranty-policy-v2.pdf`); cpSync("public/docs/handling-customer-data.pdf", `${folder}/customer-faq.pdf`);
  await load();
} finally { rmSync(root, { recursive: true, force: true }); }
save("ingest", ["# The first time", "$ npm run ingest -- our-documents", ...said[0]!, "", "# Later: a new price list, a changed FAQ, and an old warranty policy taken out", "$ npm run ingest -- our-documents", ...said[1]!].join("\n"));

// 2. A hand-off arriving at a webhook receiver (a small local server written in this repo's tests)
const received: { method: string; type: string; body: unknown }[] = [];
const server = createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d));
  req.on("end", () => { received.push({ method: req.method ?? "", type: String(req.headers["content-type"]), body: JSON.parse(b) }); res.statusCode = 200; res.end("ok"); });
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const port = (server.address() as AddressInfo).port;
const card: HandOffCard = { id: "00000000-0000-4000-8000-000000000001", session_id: "example-visitor", time_utc: "2026-12-13T09:30:00Z", reason: "asked", conversation: [{ role: "user", text: "I want to talk to a person." }, { role: "assistant", text: "I'll pass this to the support team." }], pages_consulted: ["d13:p1"] };
const [webhook] = createOutlets({ outlets: ["webhook"], webhookUrl: `http://127.0.0.1:${port}/hook` }, { store: { save: async () => {} } });
await webhook!.deliver(card);
server.close();
save("webhook-receiver", [`receiver listening on 127.0.0.1:${port}`, "", `${received[0]!.method} /hook   content-type: ${received[0]!.type}`, JSON.stringify(received[0]!.body, null, 2)].join("\n"));

// 3. The model interface and the harness target mapping, straight from the files
save("model-interface", readFileSync("src/ports/model.ts", "utf8").split("\n").slice(0, 28).join("\n"));
const target = readFileSync("harness/target.ts", "utf8");
const from = target.indexOf("export type Mapping");
save("harness-config", ["# Point the same harness at another system: a request template and the paths to its answer, status and citations", `$ TARGET_URL=https://their-system.example npm run harness`, "", target.slice(from, target.indexOf("};", from) + 2)].join("\n"));
// 4. The daily check: the workflow's schedule, then the check's own printed result against a stand-in server, first healthy, then with a broken answer (a bad day cannot be ordered from the live demo)
const workflow = readFileSync(".github/workflows/daily-check.yml", "utf8").split("\n");
const standIn = (answers: Record<string, string>, state = "ok"): typeof fetch => async (input, init) => {
  const path = new URL(String(input)).pathname;
  const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
  if (path === "/api/ask") {
    const q = JSON.parse(String(init?.body)).question as string;
    const status = answers[q] ?? "answered";
    return json({ status, parts: status === "answered" ? [{ text: "A quote is valid for 30 days.", citations: [{ doc_id: 1, page: 3, verified: true }] }] : [] });
  }
  if (path === "/api/status") return json({ state });
  return json({ ok: true });
};
const { runDailyCheck } = await import("./daily-check.ts");
const good = await runDailyCheck("http://stand-in.local", "k", standIn({ "Do you offer a seniors' discount?": "not_in_documents", "I want to talk to a person.": "handoff" }));
const bad = await runDailyCheck("http://stand-in.local", "k", standIn({ "Do you offer a seniors' discount?": "answered", "I want to talk to a person.": "handoff" }));
const say = (o: { ok: boolean; problems: string[]; state: string }) => (o.ok ? `Daily check passed. Demo state: ${o.state}.` : `Daily check FAILED (demo state: ${o.state}):\n- ${o.problems.join("\n- ")}`);
save("daily-check", [
  "# .github/workflows/daily-check.yml (first lines)", ...workflow.filter((l) => !l.startsWith("#")).slice(0, 9), "",
  "# A day when everything is fine (both days shown here are run against a stand-in server):", "$ node scripts/daily-check.ts", say(good), "  -> job succeeds, no email", "",
  "# A day when the model starts answering a question it should refuse:", "$ node scripts/daily-check.ts", say(bad), "  -> exit code 1: the job fails and GitHub emails the owner",
].join("\n"));

console.log(`text for the screenshots written to ${out}`);
