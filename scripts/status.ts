// "Failing for the right reasons" as a number. Runs the unit, worker and browser tests and sorts every failure into:
//   not built yet  - the failure says so (NotBuilt, a 501 not_built from the stub Worker, a missing file or screenshot, a page without its screen)
//   wrong reason   - anything else: a typo, a broken import, a missing browser, a server that did not start
// Passing tests are the harness, the document set, the test set and the checks that have nothing to build yet.
// Usage: node scripts/status.ts [--skip-e2e]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

type Row = { suite: string; title: string; status: "passed" | "failed" | "skipped"; message: string };
const rows: Row[] = [];
const run = (cmd: string, args: string[], env: Record<string, string> = {}) => spawnSync(cmd, args, { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 1 << 28 });

const NOT_BUILT = [/NOT BUILT/, /not_built/, /is not built yet/, /not written yet/, /not been captured yet/, /ENOENT.*(daily-check|case-study)/];
const E2E_NOT_BUILT = [/the screens are not built yet/]; // only the explicit marker from e2e/helpers.ts: a timeout or a missing locator is a wrong reason
const E2E_WRONG = [/ERR_CONNECTION|ERR_EMPTY|Executable doesn't exist|webServer|Cannot find module|SyntaxError|ReferenceError|browserType\.launch|Target page, context or browser has been closed|ERR_NAME_NOT_RESOLVED/];

const v = run("npx", ["vitest", "run", "--reporter=json", "--outputFile=test-results/vitest.json"]);
if (!existsSync("test-results/vitest.json")) { console.error("vitest produced no report:\n" + v.stdout + v.stderr); process.exit(2); }
const vj = JSON.parse(readFileSync("test-results/vitest.json", "utf8")) as { testResults: { name: string; message?: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] };
for (const f of vj.testResults) {
  if (f.assertionResults.length === 0) rows.push({ suite: f.name.replace(process.cwd() + "/", ""), title: "(file did not load)", status: "failed", message: f.message ?? "no tests ran" });
  for (const a of f.assertionResults) rows.push({ suite: f.name.replace(process.cwd() + "/", ""), title: a.fullName, status: a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "skipped", message: a.failureMessages.join(" ") });
}

if (!process.argv.includes("--skip-e2e")) {
  const p = run("npx", ["playwright", "test", "--reporter=json"], { PLAYWRIGHT_BROWSERS_PATH: "0", PLAYWRIGHT_JSON_OUTPUT_NAME: "test-results/e2e.json" });
  if (existsSync("test-results/e2e.json")) {
    type Suite = { title: string; file?: string; specs?: { title: string; tests: { projectName: string; results: { status: string; error?: { message: string } }[] }[] }[]; suites?: Suite[] };
    const walk = (s: Suite, file: string) => {
      for (const sp of s.specs ?? []) for (const t of sp.tests) {
        const r = t.results.at(-1);
        rows.push({ suite: `${s.file ?? file} [${t.projectName}]`, title: sp.title, status: r?.status === "passed" ? "passed" : r?.status === "skipped" ? "skipped" : "failed", message: r?.error?.message ?? "" });
      }
      for (const c of s.suites ?? []) walk(c, s.file ?? file);
    };
    for (const s of (JSON.parse(readFileSync("test-results/e2e.json", "utf8")) as { suites: Suite[] }).suites) walk(s, s.file ?? "");
  } else rows.push({ suite: "e2e", title: "(browser tests did not run)", status: "failed", message: p.stdout + p.stderr });
}

const failed = rows.filter((r) => r.status === "failed");
const isE2e = (r: Row) => r.suite.includes("[");
const notBuilt = failed.filter((r) => (isE2e(r) ? E2E_NOT_BUILT.some((x) => x.test(r.message)) && !E2E_WRONG.some((x) => x.test(r.message)) : NOT_BUILT.some((x) => x.test(r.message))));
const wrong = failed.filter((r) => !notBuilt.includes(r));
const count = (pred: (r: Row) => boolean) => rows.filter(pred).length;
const line = (label: string, f: (r: Row) => boolean) => `  ${label.padEnd(22)} passed ${String(count((r) => f(r) && r.status === "passed")).padStart(4)}   not built yet ${String(count((r) => f(r) && notBuilt.includes(r))).padStart(4)}   wrong reason ${String(count((r) => f(r) && wrong.includes(r))).padStart(3)}   skipped ${count((r) => f(r) && r.status === "skipped")}`;
console.log("\nTest status");
console.log(line("unit (Node)", (r) => r.suite.startsWith("test/unit")));
console.log(line("worker (workerd + D1)", (r) => r.suite.startsWith("test/worker")));
console.log(line("browser (Playwright)", isE2e));
console.log(line("all", () => true));
if (wrong.length) { console.log("\nFAILING FOR THE WRONG REASON:"); for (const r of wrong) console.log(`- ${r.suite} :: ${r.title}\n    ${r.message.split("\n").slice(0, 3).join(" | ").slice(0, 400)}`); }
process.exit(wrong.length ? 1 : 0);
