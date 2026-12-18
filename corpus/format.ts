import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export type DocMeta = {
  id: number;
  slug: string;
  title: string;
  audience: "customers" | "staff";
  version: string;
  supersededBy: number | null;
  layout: "single" | "two-column";
  expectedPages: number;
  pages: string[]; // Markdown source, one entry per printed page
};

const PAGE_BREAK = /^<!-- page -->\s*$/m;

export function parseDoc(file: string, raw: string): DocMeta {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!m) throw new Error(`${file}: missing front matter`);
  const fm: Record<string, string> = {};
  for (const l of m[1]!.split("\n")) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(l);
    if (kv) fm[kv[1]!] = kv[2]!.trim();
  }
  for (const k of ["id", "title", "audience", "version", "pages"]) if (!(k in fm)) throw new Error(`${file}: front matter lacks "${k}"`);
  if (fm.audience !== "customers" && fm.audience !== "staff") throw new Error(`${file}: audience must be customers or staff`);
  return {
    id: Number(fm.id), slug: file.replace(/^\d+-|\.md$/g, ""), title: fm.title!, audience: fm.audience,
    version: fm.version!, supersededBy: fm.superseded_by ? Number(fm.superseded_by) : null,
    layout: fm.layout === "two-column" ? "two-column" : "single", expectedPages: Number(fm.pages),
    pages: m[2]!.split(PAGE_BREAK).map((p) => p.trim()).filter((p) => p.length > 0),
  };
}

export function loadCorpus(dir: string): DocMeta[] {
  return readdirSync(dir).filter((f) => /^\d+-.*\.md$/.test(f)).sort()
    .map((f) => parseDoc(f, readFileSync(join(dir, f), "utf8")));
}

export const COMPANY = "Brightnook Home Services";
