import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// D-59: nothing listed is only a plan. A feature without a test, a named test that does not exist, an off-in-demo feature
// without its polite line, or a feature with no proof of it working fails the build.
type Feature = { id: string; feature: string; benefit: string; in_demo: boolean; not_in_demo?: string; shown?: string; tests: string[] };
const features = (JSON.parse(readFileSync("docs/features.json", "utf8")) as { features: Feature[] }).features;

describe("docs/features.json", () => {
  it("lists each feature once, with a client benefit", () => {
    expect(new Set(features.map((f) => f.id)).size).toBe(features.length);
    for (const f of features) expect(f.benefit.length, f.id).toBeGreaterThan(10);
  });
  it.each(features.map((f) => [f.id, f] as const))("%s has at least one test, and each named test exists", (_id, f) => {
    expect(f.tests.length).toBeGreaterThan(0);
    for (const t of f.tests) {
      const [file, title] = t.split("::");
      expect(existsSync(file!), `${t}: file ${file} does not exist`).toBe(true);
      expect(readFileSync(file!, "utf8"), `${t}: no test or group titled "${title}"`).toContain(title!);
    }
  });
  it.each(features.filter((f) => !f.in_demo).map((f) => [f.id, f] as const))("%s is off in the demo, so it has the polite line", (_id, f) => {
    expect(f.not_in_demo ?? "").toMatch(/^Not in this demo: .+ In a real deployment, .+/);
  });
  it.each(features.map((f) => [f.id, f] as const))("%s has proof of it working (a screenshot that exists)", (_id, f) => {
    expect(f.shown, "shown").toBeTruthy();
    expect(existsSync(f.shown!), `${f.shown} has not been captured yet`).toBe(true);
  });
  it("says nothing about plans: no 'planned', 'coming soon' or 'roadmap'", () => {
    expect(JSON.stringify(features)).not.toMatch(/\b(planned|coming soon|roadmap|will be added)\b/i);
  });
  it("shows no contact details (a rule of this sample): no email, phone or contact link in any feature text", () => {
    expect(JSON.stringify(features)).not.toMatch(/@[\w-]+\.|https?:\/\/|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|mailto:|tel:/i);
  });
});
