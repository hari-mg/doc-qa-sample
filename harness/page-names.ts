// A cited page in words: "d02:p1" is "Warranty policy, version 3 (2026), page 1". The titles are the demo's own list of documents.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let titles: Map<number, string> | null = null;
export function pageInWords(ref: string): string {
  titles ??= new Map((JSON.parse(readFileSync(fileURLToPath(import.meta.resolve("../public/docs/manifest.json")), "utf8")) as { id: number; title: string }[]).map((d) => [d.id, d.title]));
  const m = /^d(\d+):p(\d+)$/.exec(ref), title = m && titles.get(Number(m[1]));
  return m && title ? `${title}, page\u00a0${Number(m[2])}` : ref;
}
