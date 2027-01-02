import { describe, expect, it } from "vitest";
import { readIfBuilt } from "./helpers/built.ts";

// Design review, design step: the FAQ said "2026.1" while the policies say "version 3" and "version 2". One style of version everywhere: a whole number.
type Manifest = { id: number; title: string; version: string }[];
describe("document versions", () => {
  const manifest = () => JSON.parse(readIfBuilt("public/docs/manifest.json")) as Manifest;
  it("every document's version is a whole number, the same style as 'Warranty policy, version 3'", () => {
    for (const d of manifest()) expect(d.version, `${d.title}`).toMatch(/^\d+$/);
  });
  it("a title that names a version agrees with the manifest", () => {
    for (const d of manifest()) { const m = /version (\d+)/i.exec(d.title); if (m) expect(d.version, d.title).toBe(m[1]); }
  });
});
