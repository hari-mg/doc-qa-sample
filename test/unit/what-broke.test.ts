import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Docs/what-broke.md names each change with before and after numbers, and every report links to it.
// A number written by hand can drift from the run it describes, so the file's headline figure for each saved release run is checked against that run's own results.json.
const RUNS: { dir: string; label: string }[] = [
  { dir: "claude-sonnet-run1", label: "Run 1, original cases, prompt p2" },
  { dir: "claude-sonnet", label: "Run 2, corrected cases, prompt p2" },
  { dir: "claude-sonnet-v2", label: "Version 2, prompt p3" },
  { dir: "claude-sonnet-v3", label: "Version 3, prompt p4" },
  { dir: "claude-opus-v2", label: "Opus, version 2" },
  { dir: "gemma-4-v2", label: "Free demo model, version 2" },
  { dir: "gemma-4-v3", label: "Free demo model, version 3, prompt p4" },
  { dir: "claude-sonnet-5-6-p15", label: "Run 11, prompt p15" },
  { dir: "claude-sonnet-5-6-p15-price", label: "Run 12, prompt p15 with a rule about prices" },
];

describe("docs/what-broke.md", () => {
  it("exists, because every report ends 'See docs/what-broke.md'", () => {
    expect(existsSync("docs/what-broke.md")).toBe(true);
  });
  it.each(RUNS)("states the answerable score of $label exactly as that run's results.json does", ({ dir, label }) => {
    const text = readFileSync("docs/what-broke.md", "utf8");
    const run = JSON.parse(readFileSync(`docs/release/${dir}/results.json`, "utf8")) as { marks: { value: string; counts: string }[] };
    const m = run.marks[0]!;
    const row = text.split("\n").find((l) => l.includes(label));
    expect(row, `a line naming "${label}"`).toBeTruthy();
    expect(row, `the ${label} line carries ${m.counts} and ${m.value}`).toContain(m.counts);
    expect(row).toContain(m.value);
  });
  it("says that the held-out cases were edited after results were seen, and that every run is kept", () => {
    const text = readFileSync("docs/what-broke.md", "utf8").toLowerCase();
    expect(text).toMatch(/edited after/);
    expect(text).toMatch(/every run is kept/);
  });
  it("uses no em dashes", () => {
    expect(readFileSync("docs/what-broke.md", "utf8")).not.toContain("—");
  });
});
