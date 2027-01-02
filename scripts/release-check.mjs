// Release check. The only thing that writes .release-check/passed.json, which the
// release gate on the owner's computer requires before any deploy or remote migration on this repo.
// It asks for the review record of the commit (scripts/reviewed.mjs), then runs every suite in order and stops at the first failure: typecheck, unit tests, Worker tests, the status script
// (wrong reason must stay 0), then the whole Playwright suite on all three projects (laptop Chromium, Pixel 7, iPhone 14
// WebKit; this includes e2e/a11y.spec.ts and the design review tests). One retry is allowed for the e2e run, because the
// WebKit phone project has a known flake (a different test each run, each passing alone; HANDOFF State); Playwright
// prints every test that passed only on retry as "flaky", so it stays visible in the output.
// The working tree must be clean before and after, so the proof names exactly the commit that passed.
// `npm ci` is left out: it would reinstall node_modules for no check.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { reviewed } from "./reviewed.mjs";

const run = (cmd, args, env = {}) => spawnSync(cmd, args, { stdio: "inherit", shell: false, env: { ...process.env, ...env } });
const out = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" }).stdout.trim();

rmSync(".release-check", { recursive: true, force: true });
if (out("git", ["status", "--porcelain"])) {
  console.error("Release check: commit or stash your changes first; the proof must name a clean commit.");
  process.exit(1);
}
const head = out("git", ["rev-parse", "HEAD"]);
// First, because it takes a second and the rest takes minutes: no commit goes out before every line of the review was tried on it (2026-12-31).
const review = reviewed(head);
console.log(`Release check: was ${head.slice(0, 7)} reviewed?\n${review.why}`);
if (!review.ok) {
  console.error("\nRelease check FAILED at: the review record. Nothing may be released.");
  process.exit(1);
}
const steps = [
  ["npm", ["run", "typecheck"]],
  ["npm", ["test"]],
  ["npm", ["run", "test:worker"]],
  ["node", ["scripts/status.ts", "--skip-e2e"]],
  ["npm", ["run", "test:e2e", "--", "--reporter=line", "--retries=1"]],
];
for (const [cmd, args, env] of steps) {
  console.log(`\nRelease check: ${cmd} ${args.join(" ")}`);
  const r = run(cmd, args, env);
  if (r.status !== 0) {
    console.error(`\nRelease check FAILED at: ${cmd} ${args.join(" ")}. Nothing may be released.`);
    process.exit(1);
  }
}
if (out("git", ["status", "--porcelain"]) || out("git", ["rev-parse", "HEAD"]) !== head) {
  console.error("Release check: the tree or commit changed while checking. Run it again.");
  process.exit(1);
}
mkdirSync(".release-check", { recursive: true });
writeFileSync(".release-check/passed.json", JSON.stringify({ head, at: new Date().toISOString() }, null, 2) + "\n");
console.log(`\nRelease check passed on ${head.slice(0, 7)}. Release commands are open for 12 hours on this commit.`);
