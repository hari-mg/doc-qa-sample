import { existsSync } from "node:fs";
import { readIfBuilt } from "./helpers/built.ts";
import { describe, expect, it } from "vitest";

// SPEC section 11 and Choice 5: a scheduled GitHub Actions workflow in the private repo, at an odd minute, posting its result with the harness key from an Actions secret.
const FILE = ".github/workflows/daily-check.yml";
// The public copy leaves the workflow out (it runs in the private repo); PUBLIC-COPY.txt is written only by scripts/make-public-copy.ts.
describe.skipIf(existsSync("PUBLIC-COPY.txt"))("daily check workflow", () => {
  it("exists", () => expect(existsSync(FILE), `${FILE} is not written yet`).toBe(true));
  it("runs on a schedule at an odd minute, never at :00 (GitHub drops queued jobs at the start of the hour)", () => {
    const text = readIfBuilt(FILE);
    const m = /cron:\s*['"]?(\d+)\s+(\S+)\s+\*\s+\*\s+\*/.exec(text);
    expect(m, "a daily cron line").not.toBeNull();
    expect([0, 5, 10, 15, 20, 30, 45]).not.toContain(Number(m![1]));
  });
  it("reads the harness key from an Actions secret and writes none into the file", () => {
    const text = readIfBuilt(FILE);
    expect(text).toMatch(/secrets\.HARNESS_KEY/);
    expect(text).not.toMatch(/HARNESS_KEY:\s*['"]?[A-Za-z0-9]{16,}/);
  });
  it("can be started by hand, so the one deliberate failure at build time can be triggered", () => expect(readIfBuilt(FILE)).toMatch(/workflow_dispatch/));
  it("also runs the 30-day clean-up through the admin call, since the Worker has no cron (SPEC 10.1)", () => {
    const text = readIfBuilt(FILE);
    expect(text).toMatch(/api\/admin\/purge/);
  });
  it("is skipped until the demo is deployed, so a live schedule with no secrets cannot email Hari a failure every day", () => {
    const text = readIfBuilt(FILE);
    expect(text).toMatch(/if:\s*\$\{\{\s*vars\.DEMO_DEPLOYED == 'true'/);
    expect(text).toMatch(/inputs\.fail_on_purpose/); // the deliberate failure can still be started by hand before deploy
  });
  it("asks the three fixed questions and posts the result back to the demo", () => {
    const text = readIfBuilt(FILE);
    expect(text).toMatch(/daily-check/);
    expect(text).toMatch(/check-result/);
  });
});
