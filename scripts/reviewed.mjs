// Was this commit reviewed, line by line? The private repo keeps its review records beside it, in ../../reviews, and `ready.py` there refuses a commit
// whose record is missing or incomplete. The public copy has no such records and is not released from, so there the question is not asked.
// Usage: node scripts/reviewed.mjs <commit> [folder with ready.py]
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PRIVATE = ["HANDOFF.md", "SPEC.md", "CLAUDE.md"]; // any one of them: make-public-copy.ts leaves all three out
/** { ok, why }: `ok` false stops the release. */
export function reviewed(commit, repo = ".", folder = join(repo, "../../reviews")) {
  if (!PRIVATE.some((f) => existsSync(join(repo, f)))) return { ok: true, why: "this is the public copy, which keeps no review records" };
  const script = join(folder, "ready.py");
  if (!existsSync(script)) return { ok: false, why: `${script} is missing, so nothing shows that this commit was reviewed` };
  const r = spawnSync("python3", [script, "doc-qa", commit], { encoding: "utf8" });
  return { ok: r.status === 0, why: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}`.trim() };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ok, why } = reviewed(process.argv[2] ?? "", ".", ...process.argv.slice(3, 4));
  console.log(why); process.exit(ok ? 0 : 1);
}
