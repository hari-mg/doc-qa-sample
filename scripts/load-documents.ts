// Loads a folder of PDFs into this copy of the app: adds what is new, replaces what changed, removes what is gone, and says so (review finding 6). `npm run ingest` runs it.
// Two halves, in this order: the running app takes the text and indexes it (src/documents.ts); then the files the page serves are written: the PDFs, the list, the text of each page.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, renameSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { textHash, tooLarge, type LoadedDocument } from "../src/documents.ts";
import { contactsIn, factsNotIn } from "../src/facts.ts";
import { readPdf } from "../src/ingest.ts";
import { nodeFolderSource } from "../src/ingest-node.ts";
import { quoteAppearsOnPage } from "../src/verify.ts";
import { fillPage, webManifest, type Company } from "./page.ts";

type Entry = { id: number; slug: string; title: string; /** Whom its rules are for, and the days they cover (src/labels.ts); optional. */ applies_to?: string; applies_from?: string; applies_until?: string; /** Two or three words shown beside its title, "For 2025 repairs", instead of "Replaced". */ tag?: string; audience: string; version: string | null; superseded_by: number | null; pages: number; pdf_path: string; /** false: no picture of each page, so the page view shows the text and the PDF. */ pictures?: boolean };
type Block = { t: "p"; text: string };
export type LoadOptions = { from: string; to: string; key: string; root?: string; dryRun?: boolean; /** Send every document again, changed or not: for a new or emptied index. */ all?: boolean; fetcher?: typeof fetch; say?: (line: string) => void };
export type Loaded = { added: string[]; replaced: string[]; removed: string[]; unchanged: string[]; warnings: string[] };

const readJson = <T>(file: string, fallback: T): T => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : fallback);
/** Every piece of text in the kept form of a page (a heading, a paragraph, a list item, a table cell), as letters and digits only. */
const letters = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const pieces = (v: unknown, key = ""): string[] => typeof v === "string" ? (key === "t" ? [] : [letters(v)]) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => pieces(x, k)) : [];
/** Do the page texts we show hold these words? They may lack a page's running head and foot (about 70 letters in the demo's own documents), nothing more. */
const PAGE_EDGES = 100;
const shows = (kept: unknown, pages: string[]): boolean => Array.isArray(kept) && kept.length === pages.length && pages.every((text, i) => {
  const now = letters(text), had = pieces(kept[i]);
  return had.every((p) => now.includes(p)) && now.length - had.join("").length <= PAGE_EDGES;
});
/** The name a PDF is served under: the server's rule for PDFs knows only ".pdf". */
const served = (file: string) => file.replace(/\.pdf$/i, ".pdf");
const AUDIENCES = ["customers", "staff"];
/** The folder's own list, when it has one, checked before anything is changed. */
function checked(list: unknown, folder: string): Entry[] {
  const wrong = (why: string) => new Error(`manifest.json in ${folder} ${why}. public/docs/manifest.json shows the form; nothing was changed`);
  if (list === null) return [];
  if (!Array.isArray(list)) throw wrong("is not a list");
  return list.map((m, i) => {
    if (typeof m?.pdf_path !== "string") throw wrong(`gives no pdf_path in entry ${i + 1}`);
    const audience = m.audience === undefined ? undefined : String(m.audience).toLowerCase();
    if (audience !== undefined && !AUDIENCES.includes(audience)) throw wrong(`has the audience "${m.audience}" for ${m.pdf_path}: use ${AUDIENCES.join(" or ")}`);
    for (const day of ["applies_from", "applies_until"] as const) if (m[day] !== undefined && !/^\d{4}-\d\d-\d\d$/.test(String(m[day]))) throw wrong(`has ${day} "${m[day]}" for ${m.pdf_path}: write the day as 2026-01-31`);
    return { ...m, audience };
  });
}
const caseOf = (m?: Entry) => ({ ...(m?.applies_to ? { applies_to: m.applies_to } : {}), ...(m?.applies_from ? { applies_from: m.applies_from } : {}), ...(m?.applies_until ? { applies_until: m.applies_until } : {}), ...(m?.tag ? { tag: String(m.tag) } : {}) });
const titleOf = (file: string) => { const t = file.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** A PDF gives lines, not paragraphs: a line well short of the longest one, or one that ends a sentence, ends the paragraph. */
export function paragraphs(lines: string): Block[] {
  const all = lines.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean), full = Math.max(0, ...all.map((l) => l.length)) * 0.75;
  const out: string[] = []; let open = false;
  for (const l of all) { if (open) out[out.length - 1] += ` ${l}`; else out.push(l); open = l.length >= full && !/[.!?:]$/.test(l); }
  return out.map((text) => ({ t: "p", text }));
}

export async function loadFolder(o: LoadOptions): Promise<Loaded> {
  const say = o.say ?? console.log, fetcher = o.fetcher ?? fetch, root = o.root ?? ".", site = join(root, "public/docs");
  const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetcher(new URL(`/api/admin/documents${path}`, o.to), { method, headers: { authorization: `Bearer ${o.key}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
      .catch(() => { throw new Error(`nothing answers at ${o.to}: start the app first (npm run dev:ollama), or give its address with --to`); });
    if (res.status === 401) throw new Error(`${o.to} refused the key: set HARNESS_KEY to the one it was started with`);
    if (res.status === 404) throw new Error(`${o.to} does not take documents: set LOAD_DOCUMENTS to "on" for it`);
    if (!res.ok) throw new Error(`${o.to} answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  };

  // 1. What the folder holds. A manifest.json in it may give titles, readers and versions; without one the file names do.
  const source = nodeFolderSource(o.from), files = (await source.pdfNames()).sort();
  if (files.length === 0) throw new Error(`there is no PDF in ${resolve(o.from)}: nothing was changed`);
  const same = resolve(o.from) === resolve(site);
  const list = await source.manifest().catch(() => { throw new Error(`manifest.json in ${resolve(o.from)} cannot be read as JSON; nothing was changed`); });
  const given = new Map(checked(list, resolve(o.from)).map((m) => [served(basename(m.pdf_path)), m]));
  const current = readJson<Entry[]>(join(site, "manifest.json"), []), byFile = new Map(current.map((m) => [basename(m.pdf_path), m]));
  // Only names inside public/docs are ever written or deleted, whatever a list says.
  const loaded = new Map((await api<{ documents: LoadedDocument[] }>("GET", "")).documents.map((d) => [d.doc_id, d]));
  let next = Math.max(0, ...current.map((m) => m.id), ...loaded.keys()) + 1;
  const result: Loaded = { added: [], replaced: [], removed: [], unchanged: [], warnings: [] };
  const docs: { from: string; file: string; id: number; pages: { text: string; lines: string }[]; index: boolean; write: boolean; /** The same words as the document that was served under this name. */ sameText: boolean }[] = [];
  const shown = readJson<Record<string, unknown>>(join(site, "pages.json"), {});
  for (const from of files) {
    const file = served(from), bytes = await source.bytes(from);
    if (docs.some((d) => d.file === file)) throw new Error(`${from} and another file would both be ${file}: rename one; nothing was changed`);
    const pages = await readPdf(new Uint8Array(bytes)).catch((e) => { throw new Error(`${from} cannot be read (${e instanceof Error ? e.message : String(e)}): repair it or take it out; nothing was changed`); });
    const blank = pages.flatMap((p, i) => (p.text === "" ? [i + 1] : []));
    if (blank.length === pages.length) { result.warnings.push(`${file} has no text in it (a scan?), so it was left out: run text recognition on it first.`); continue; }
    if (tooLarge(pages.map((p) => p.text))) throw new Error(`${file} has too much text for one document: split it in two; nothing was changed`);
    if (blank.length > 0) result.warnings.push(`${file}: no text on page ${blank.join(", ")}, so nothing there can be found.`);
    const known = byFile.get(file), id = known?.id ?? next++, was = loaded.get(id);
    const index = was?.hash !== (await textHash(pages.map((p) => p.text)));
    // In the app's own folder the file is already in place, so a new name or other words in its page text are what tell that the list and the page text are old.
    const write = !known || (same ? !shows(shown[id], pages.map((p) => p.text)) : !existsSync(join(site, file)) || !readFileSync(join(site, file)).equals(Buffer.from(bytes)));
    docs.push({ from, file, id, pages, index, write, sameText: !write || shows(shown[id], pages.map((p) => p.text)) });
    (!known || !was ? result.added : index || write ? result.replaced : result.unchanged).push(file);
  }
  if (docs.length === 0) throw new Error(`no PDF in ${resolve(o.from)} has any text: nothing was changed`);
  const keep = new Set(docs.map((d) => d.id)), gone = [...new Set([...current.map((m) => m.id), ...loaded.keys()])].filter((id) => !keep.has(id));
  result.removed = gone.map((id) => { const m = current.find((x) => x.id === id); return m ? basename(m.pdf_path) : `document ${id}`; });

  for (const [word, list] of [["added", result.added], ["replaced", result.replaced], ["removed", result.removed]] as const) for (const f of list) say(`${o.dryRun ? "would be " : ""}${word.padEnd(9)} ${f}`);
  if (result.unchanged.length > 0) say(`unchanged ${result.unchanged.length} ${result.unchanged.length === 1 ? "document" : "documents"}`);

  // 2. The running app's index.
  if (!o.dryRun) {
    for (const d of docs.filter((x) => x.index || o.all)) await api("PUT", `/${d.id}`, { pages: d.pages.map((p) => p.text) });
    for (const id of gone) if (loaded.has(id)) await api("DELETE", `/${id}`);
  }

  // 3. The files the page serves.
  const idOf = new Map(docs.map((d) => [d.file, d.id])), givenById = new Map([...given].map(([file, m]) => [m.id, file]));
  const manifest = docs.map((d): Entry => {
    const known = byFile.get(d.file), m = given.get(d.file), newer = m?.superseded_by ? idOf.get(givenById.get(m.superseded_by) ?? "") ?? null : null;
    if (known && !d.write && (same || !m)) return { ...known, pages: d.pages.length, superseded_by: known.superseded_by && keep.has(known.superseded_by) ? known.superseded_by : null };
    return { id: d.id, slug: d.file.replace(/\.pdf$/i, ""), title: m?.title ?? known?.title ?? titleOf(d.file), ...caseOf(m ?? (d.sameText ? known : undefined)), audience: m?.audience ?? known?.audience ?? "customers", version: m?.version ?? null, superseded_by: newer, pages: d.pages.length, pdf_path: `docs/${d.file}`, ...(d.write || known?.pictures === false ? { pictures: false } : {}) };
  }).sort((a, b) => a.id - b.id);
  const printed = (line: { doc_id?: number; page?: number; text: string }) => quoteAppearsOnPage(line.text, docs.find((d) => d.id === line.doc_id)?.pages[(line.page ?? 0) - 1]?.text ?? "");
  const company = readJson<Company>(join(root, "config/company.json"), {} as Company);
  if (!o.dryRun) {
    const texts = readJson<Record<string, unknown>>(join(site, "pages.json"), {}), geo = readJson<Record<string, unknown>>(join(site, "geo.json"), {});
    const boxes = readJson<Record<string, unknown>>(join(site, "boxes.json"), {});
    const drop = (id: number) => { delete geo[id]; delete texts[id]; delete boxes[id]; if (existsSync(join(site, "pages"))) for (const f of readdirSync(join(site, "pages"))) if (f.startsWith(`${id}-`)) rmSync(join(site, "pages", f)); };
    mkdirSync(site, { recursive: true });
    for (const m of current) if (!keep.has(m.id)) { drop(m.id); if (!same) rmSync(join(site, basename(m.pdf_path)), { force: true }); }
    for (const d of docs.filter((x) => x.write)) { drop(d.id); if (same) { if (d.from !== d.file) renameSync(join(site, d.from), join(site, d.file)); } else { rmSync(join(site, d.file), { force: true }); copyFileSync(join(o.from, d.from), join(site, d.file)); } /* a link there is replaced, never written through */ texts[d.id] = d.pages.map((p) => paragraphs(p.lines)); }
    if (!same || gone.length > 0 || docs.some((d) => d.write)) for (const [f, v] of [["manifest.json", manifest], ["pages.json", texts], ["geo.json", geo], ["boxes.json", boxes]] as const) writeFileSync(join(site, f), JSON.stringify(v, null, f === "manifest.json" ? 2 : 0) + "\n");
    const page = join(root, "public/index.html");
    writeFileSync(page, fillPage(readFileSync(page, "utf8"), company, manifest, printed));
    writeFileSync(join(root, "public/site.webmanifest"), webManifest(company));
  }

  // 4. What the owner must know.
  for (const [kind, line] of Object.entries(company.safety ?? {})) {
    if (line.doc_id !== undefined && !printed(line)) result.warnings.push(`The safety line for "${kind}" in config/company.json is not on document ${line.doc_id}, page ${line.page}. Visitors in danger see that line first: put your own there.`);
  }
  // An answer passes on only the phone numbers and addresses the company has listed, so name the ones it has not.
  const unlisted = contactsIn(docs.flatMap((d) => d.pages.map((p) => p.text)).join("\n")).filter((c) => factsNotIn(c, [], { contacts: company.contacts }).length > 0);
  if (unlisted.length > 0) result.warnings.push(`Your documents print ${unlisted.length === 1 ? "a phone number or address" : "phone numbers or addresses"} that no answer will pass on until ${unlisted.length === 1 ? "it is" : "they are"} in "contacts" in config/company.json: ${unlisted.slice(0, 12).join(", ")}${unlisted.length > 12 ? `, and ${unlisted.length - 12} more` : ""}.`);
  for (const w of result.warnings) say(`NOTE      ${w}`);
  say(`${o.dryRun ? "nothing changed; it would hold" : "now holds"} ${manifest.length} ${manifest.length === 1 ? "document" : "documents"}, ${manifest.reduce((s, m) => s + m.pages, 0)} pages`);
  return result;
}
