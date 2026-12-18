import { describe, expect, it } from "vitest";
import { glanceFacts } from "../../scripts/glance.ts";

// Control room, round 3: once a release run exists, the case study's key figures lead with what was measured, not with what went in.
const marks = (passed: boolean[]) => passed.map((pass, i) => ({ name: `mark ${i + 1}`, bar: "x", value: String(i), counts: "", pass }));
const release = { meta: { release: true, model: "some-model", split: "held_out", runs_per_question: 3 }, marks: [
  { name: "Answerable questions answered correctly with a correct source", bar: "90% or more", value: "92.0%", counts: "23 of 25", pass: true },
  { name: "Median cost per question (Neurons)", bar: "50 or less", value: "37.1", counts: "", pass: true },
  ...marks([true, true, true, false, true]),
], all_pass: false, results: new Array(40).fill(0) };

describe("the case study's key figures", () => {
  it("lead with the inputs while no release run exists", () => {
    const g = glanceFacts([]);
    expect(g.map(([n]) => n)).toEqual(["14", "80", "7", "1 tap"]);
  });
  it("a development run with a stand-in model does not count as an outcome", () => {
    const dev = { ...release, meta: { ...release.meta, release: false } };
    expect(glanceFacts([dev]).map(([n]) => n)).toEqual(["14", "80", "7", "1 tap"]);
  });
  it("lead with the outcomes of a release run, each number taken from that run", () => {
    const g = glanceFacts([release]);
    expect(g[0]![0]).toBe("6 of 7"); // pass marks met, counted from the run's own marks
    expect(g[0]![1]).toMatch(/pass marks met/i);
    expect(g.map(([n]) => n)).toContain("92.0%");
    expect(g.map(([n]) => n)).toContain("37.1");
    expect(g.length).toBe(4);
    expect(g.at(-1)![0], "an input the run does not change stays last").toBe("1 tap");
  });
});
