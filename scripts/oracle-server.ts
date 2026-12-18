// A tiny HTTP server that answers every test question perfectly from the real documents (or with a planted fault).
// It exists to prove the harness path end to end (promptfoo -> provider -> HTTP -> scoring) before the real pipeline exists.
// Usage: node scripts/oracle-server.ts [port] [fault]
import { createServer } from "node:http";
import { loadCorpus } from "../harness/corpus.ts";
import { loadCases } from "../harness/dataset.ts";
import { OracleTarget, type Fault } from "../test/unit/helpers/fake-target.ts";

const port = Number(process.argv[2] ?? 8799);
const fault = process.argv[3] as Fault | undefined;
const corpus = await loadCorpus();
const cases = [...loadCases("dev"), ...loadCases("held_out")];
const target = new OracleTarget(corpus, cases, fault);
createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  res.setHeader("content-type", "application/json");
  try {
    if (req.method === "POST" && req.url === "/api/ask") return void res.end(JSON.stringify(await target.ask(JSON.parse(body).question)));
    const m = /^\/api\/log\/(.+)$/.exec(req.url ?? "");
    if (m) { const row = await target.log(decodeURIComponent(m[1]!)); res.statusCode = row ? 200 : 404; return void res.end(JSON.stringify(row)); }
    res.statusCode = 404; res.end("{}");
  } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: String(e) })); }
}).listen(port, "127.0.0.1", () => console.log(`oracle on http://127.0.0.1:${port}${fault ? ` with fault ${fault}` : ""}`));
