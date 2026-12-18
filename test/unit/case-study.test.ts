import { existsSync, readFileSync } from "node:fs";
import { readIfBuilt } from "./helpers/built.ts";
import { describe, expect, it } from "vitest";

// D-59 and the Upwork contact rule: the case study carries every feature, says it is a sample, and no contact details.
const FILE = "docs/case-study.md";
const features = (JSON.parse(readFileSync("docs/features.json", "utf8")) as { features: { feature: string; benefit: string }[] }).features;

describe("docs/case-study.md", () => {
  it("is written", () => expect(existsSync(FILE), `${FILE} is not written yet`).toBe(true));
  it("names every feature in docs/features.json with its benefit", () => {
    const text = readIfBuilt(FILE);
    for (const f of features) { expect(text, f.feature).toContain(f.feature); expect(text, f.benefit).toContain(f.benefit); }
  });
  it("says it is a sample project with made-up data, and ends with 'Try the demo'", () => {
    const text = readIfBuilt(FILE);
    expect(text).toMatch(/sample project with made-up data/i);
    expect(text).toMatch(/Try the demo/);
  });
  it("shows no email, phone, contact link or other contact details", () => {
    const text = readIfBuilt(FILE);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}|mailto:|tel:|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/i);
    expect(text).not.toMatch(/\bcontact (me|us|hari)/i);
  });
  it("states the measured numbers from the latest release run, not placeholders", () => expect(readIfBuilt(FILE)).not.toMatch(/\bTODO\b|\bTBD\b|XX%/));
});
