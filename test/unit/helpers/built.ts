import { existsSync, readFileSync } from "node:fs";
import { expect } from "vitest";
import { NotBuilt } from "../../../src/errors.ts";

/** Reads a file that the build has not written yet: its absence is "not built", not a typo. */
export function readIfBuilt(path: string): string {
  if (!existsSync(path)) throw new NotBuilt(`${path} is not written yet`);
  return readFileSync(path, "utf8");
}
/** Like expect(fn).toThrow(Class), but a NotBuilt from a stub is passed through so the failure names its real reason. */
export function expectThrows(fn: () => unknown, cls: new (...a: never[]) => Error): void {
  try { fn(); } catch (e) { if (e instanceof NotBuilt) throw e; expect(e).toBeInstanceOf(cls); return; }
  throw new Error(`expected a ${cls.name} but nothing was thrown`);
}
