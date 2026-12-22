// Usage: node scripts/publish-results.ts <report results.json>
// Copies one run's results.json into public/results/<id>.json and adds it to public/results/index.json (newest first), which the Test report screen reads.
// The id is the run's time and split, so a run is never overwritten.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";

const [input] = process.argv.slice(2);
if (!input) { console.error("usage: publish-results.ts <results.json>"); process.exit(2); }
const report = JSON.parse(readFileSync(input, "utf8")) as { meta: { time_utc: string; model: string; split: string; release?: boolean }; all_pass: boolean };
const id = `${report.meta.time_utc.slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}-${report.meta.split === "held_out" ? "release" : "dev"}`;
mkdirSync("public/results", { recursive: true });
writeFileSync(`public/results/${id}.json`, JSON.stringify(report));
const indexPath = "public/results/index.json";
const index = (existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : []) as { id: string }[];
// A working-model run (Mac adapter) cannot measure the log, cost and speed marks, so it is judged on its answer marks; the screen's DEMO_MARK pattern in public/app.js names the same marks.
const demoMark = /log entry|cost per question|answer time|answers arrive/;
const answerPass = (report as unknown as { marks: { name: string; pass: boolean }[] }).marks.filter((k) => !demoMark.test(k.name)).every((k) => k.pass);
const entry = { id, time_utc: report.meta.time_utc, model: report.meta.model, split: report.meta.split, release: !!report.meta.release, all_pass: report.all_pass, answer_pass: answerPass };
writeFileSync(indexPath, JSON.stringify([entry, ...index.filter((r) => r.id !== id)].sort((a, b) => (a.id < b.id ? 1 : -1))));
console.log(`published ${id}`);
