import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const file = "../../scripts/reviewed.mjs"; // a plain script with no type file
const { reviewed } = (await import(file)) as { reviewed: (commit: string, repo: string, folder?: string) => { ok: boolean; why: string } };
/** A repo folder with or without the private notes, and beside it a reviews folder whose ready.py answers as told. */
function folders(isPrivate: boolean, answer?: 0 | 1): string {
  const root = mkdtempSync(join(tmpdir(), "reviewed-")), repo = join(root, "samples/doc-qa");
  mkdirSync(repo, { recursive: true });
  if (isPrivate) writeFileSync(join(repo, "HANDOFF.md"), "");
  if (answer !== undefined) { mkdirSync(join(root, "reviews")); writeFileSync(join(root, "reviews/ready.py"), `import sys\nprint(" ".join(sys.argv[1:]))\nsys.exit(${answer})\n`); }
  return repo;
}
it("a release stops when the review of the commit is not complete, and goes on when it is", () => {
  expect(reviewed("abc1234", folders(true, 1))).toEqual({ ok: false, why: "doc-qa abc1234" });
  expect(reviewed("abc1234", folders(true, 0))).toEqual({ ok: true, why: "doc-qa abc1234" });
});
it("the private repo never passes because the records are missing", () => {
  const r = reviewed("abc1234", folders(true));
  expect(r.ok).toBe(false); expect(r.why).toContain("ready.py is missing");
});
it("the public copy, which has no records, still passes its own check", () => { expect(reviewed("abc1234", folders(false)).ok).toBe(true); });
