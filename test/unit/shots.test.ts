import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// docs/shots/shots.json is what the site reads to show this sample: every picture, its dark twin and its words (decision 10, 2026-12-22).
// That no line of text is cut at an edge is checked by scripts/capture-shots.ts itself, which stops on one.
type Shot = { file: string; alt: string; dark?: string; feature?: string; use?: "hero" | "home" };
const { shots } = JSON.parse(readFileSync("docs/shots/shots.json", "utf8")) as { shots: Shot[] };
const features = (JSON.parse(readFileSync("docs/features.json", "utf8")) as { features: { id: string; shown: string }[] }).features;
const size = (file: string) => { const b = readFileSync(file); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; };

describe("docs/shots/shots.json", () => {
  it("lists every picture in the folder, and only those", () => {
    const listed = shots.flatMap((s) => (s.dark ? [s.file, s.dark] : [s.file])).sort();
    expect(listed).toEqual(readdirSync("docs/shots").filter((f) => f.endsWith(".png")).map((f) => `docs/shots/${f}`).sort());
  });
  it("gives each feature its own picture, and the site one hero and one home picture that no feature shows", () => {
    expect(shots.filter((s) => s.feature).map((s) => [s.feature, s.file]).sort()).toEqual(features.map((f) => [f.id, f.shown]).sort());
    expect(shots.filter((s) => s.use).map((s) => s.use).sort()).toEqual(["hero", "home"]);
    for (const s of shots.filter((x) => x.use)) { expect(s.feature).toBeUndefined(); expect(existsSync(s.dark!)).toBe(true); }
  });
  it.each(shots.map((s) => [s.file, s] as const))("%s: a real description, and a dark twin of the same size", (_file, s) => {
    expect(s.alt.length).toBeGreaterThan(40);
    expect(s.alt).toMatch(/\.$/);
    expect(s.alt).not.toMatch(/\u2014|@|https?:/);
    if (s.dark) expect(size(s.dark)).toEqual(size(s.file));
  });
  it("the home picture is 16:10, and the others are clearly tall or clearly wide", () => {
    for (const s of shots) {
      const { width, height } = size(s.file), r = height / width;
      if (s.use === "home") expect(width / height).toBeCloseTo(1.6, 2);
      expect(r <= 0.85 || r > 1.15, `${s.file} is ${width}x${height}`).toBe(true);
    }
  });
});
