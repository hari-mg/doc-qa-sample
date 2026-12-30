import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadFolder, paragraphs } from "../../scripts/load-documents.ts";
import { textHash } from "../../src/documents.ts";

// Choice 8 (review finding 6): the command's side. The Worker is a small stand-in with the same three calls; the real one is tested in test/worker/documents.test.ts.
let root: string, folder: string, index: Map<number, string[]>, calls: string[], said: string[];
const worker = (async (url: URL, init: RequestInit) => {
  const id = Number(/(\d+)$/.exec(url.pathname)?.[1]);
  if (new Headers(init.headers).get("authorization") !== "Bearer k") return new Response("{}", { status: 401 });
  if (init.method === "GET") return Response.json({ documents: await Promise.all([...index].map(async ([doc_id, p]) => ({ doc_id, pages: p.length, hash: await textHash(p) }))) });
  calls.push(`${init.method} ${id}`);
  if (init.method === "PUT") index.set(id, (JSON.parse(String(init.body)) as { pages: string[] }).pages); else index.delete(id);
  return Response.json({});
}) as unknown as typeof fetch;
const load = (more = {}) => loadFolder({ from: folder, to: "http://app.test", key: "k", root, fetcher: worker, say: (l) => said.push(l), ...more });
const put = (name: string, from: string) => cpSync(`public/docs/${from}`, join(folder, name));
const site = (f: string) => join(root, "public/docs", f), json = (f: string) => JSON.parse(readFileSync(site(f), "utf8"));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "doc-qa-root-")); folder = mkdtempSync(join(tmpdir(), "doc-qa-in-"));
  mkdirSync(join(root, "public/docs/pages"), { recursive: true }); mkdirSync(join(root, "config"));
  cpSync("public/index.html", join(root, "public/index.html")); cpSync("config/company.json", join(root, "config/company.json"));
  index = new Map(); calls = []; said = [];
});

/** A one-page PDF with these lines, for the cases no document in the repo has. */
function pdfOf(lines: string[]): Buffer {
  const text = `BT /F1 10 Tf 12 TL\n${lines.map((l, i) => `${i % 60 === 0 ? "1 0 0 1 40 800 Tm " : ""}(${l}) Tj T*`).join("\n")}\nET`;
  const parts = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const at = parts.map((p, i) => { const n = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return n; }), xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

describe("npm run ingest: the folder is the whole set", () => {
  it("adds, then leaves alone, then replaces and removes, and says so each time", async () => {
    put("Opening-hours.pdf", "customer-faq.pdf"); put("prices.pdf", "price-list-2026.pdf");
    expect(await load()).toMatchObject({ added: ["Opening-hours.pdf", "prices.pdf"], replaced: [], removed: [] });
    expect(json("manifest.json")).toMatchObject([{ id: 1, title: "Opening hours", version: null, pdf_path: "docs/Opening-hours.pdf", pictures: false }, { id: 2, title: "Prices" }]);
    expect(readFileSync(join(root, "public/index.html"), "utf8")).toContain("Answers come from the 2 documents (");

    calls = [];
    expect(await load()).toMatchObject({ added: [], replaced: [], removed: [], unchanged: ["Opening-hours.pdf", "prices.pdf"] });
    expect(calls).toEqual([]);

    put("prices.pdf", "expenses-and-travel-policy.pdf"); rmSync(join(folder, "Opening-hours.pdf")); put("terms.pdf", "service-terms-and-conditions.pdf"); said = [];
    expect(await load()).toMatchObject({ added: ["terms.pdf"], replaced: ["prices.pdf"], removed: ["Opening-hours.pdf"] });
    expect(calls).toEqual(["PUT 2", "PUT 3", "DELETE 1"]);
    expect(said.slice(0, 3)).toEqual(["added     terms.pdf", "replaced  prices.pdf", "removed   Opening-hours.pdf"]);
    expect(existsSync(site("Opening-hours.pdf"))).toBe(false);
    expect(readFileSync(site("prices.pdf")).equals(readFileSync("public/docs/expenses-and-travel-policy.pdf"))).toBe(true);
    expect(Object.keys(json("pages.json"))).toEqual(["2", "3"]);
    expect(JSON.stringify(json("pages.json")["2"])).toMatch(/travel/i);
  });
  it("the page view's text of a document is the same words the answers are checked against", async () => {
    put("prices.pdf", "price-list-2026.pdf"); await load();
    const shown = json("pages.json")["1"].map((blocks: { text: string }[]) => blocks.map((b) => b.text).join(" "));
    expect(shown).toEqual(index.get(1));
  });
  it("--dry-run lists and changes nothing", async () => {
    put("prices.pdf", "price-list-2026.pdf");
    await load({ dryRun: true });
    expect(said).toContain("would be added     prices.pdf");
    expect([calls, existsSync(site("manifest.json")), existsSync(site("prices.pdf"))]).toEqual([[], false, false]);
  });
  it("a folder without a PDF, or a wrong key, or no app: nothing is touched, and the message says what to do", async () => {
    put("prices.pdf", "price-list-2026.pdf"); await load(); calls = [];
    const empty = mkdtempSync(join(tmpdir(), "doc-qa-empty-"));
    await expect(load({ from: empty })).rejects.toThrow(/no PDF in/);
    await expect(load({ key: "wrong" })).rejects.toThrow(/HARNESS_KEY/);
    await expect(load({ fetcher: (async () => { throw new Error("refused"); }) as unknown as typeof fetch })).rejects.toThrow(/start the app first/);
    await expect(load({ fetcher: (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch })).rejects.toThrow(/LOAD_DOCUMENTS/);
    expect(calls).toEqual([]);
    expect(json("manifest.json")).toHaveLength(1);
  });
  it("the folder's own manifest.json gives titles, readers and versions, whatever numbers it uses", async () => {
    put("a.pdf", "warranty-policy-v2.pdf"); put("b.pdf", "warranty-policy-v3.pdf");
    writeFileSync(join(folder, "manifest.json"), JSON.stringify([{ id: 70, title: "Warranty, 2025", audience: "staff", version: "2", superseded_by: 71, pdf_path: "a.pdf" }, { id: 71, title: "Warranty, 2026", version: "3", pdf_path: "b.pdf" }]));
    await load();
    expect(json("manifest.json")).toMatchObject([{ id: 1, title: "Warranty, 2025", audience: "staff", version: "2", superseded_by: 2 }, { id: 2, title: "Warranty, 2026", audience: "customers", superseded_by: null }]);
  });
  it("warns when the safety line is not on its page any more", async () => {
    put("prices.pdf", "price-list-2026.pdf");
    expect((await load()).warnings.join(" ")).toMatch(/safety line for "danger".*document 6, page 3/);
    expect(/<html [^>]*>/.exec(readFileSync(join(root, "public/index.html"), "utf8"))![0]).not.toContain("data-safety-href"); // and the short line links to no page then
  });
  it("run on the app's own folder, a new file and a changed one are written like any other", async () => {
    put("prices.pdf", "price-list-2026.pdf"); put("terms.pdf", "service-terms-and-conditions.pdf"); await load();
    cpSync("public/docs/customer-faq.pdf", site("faq.pdf")); cpSync("public/docs/expenses-and-travel-policy.pdf", site("prices.pdf"));
    expect(await load({ from: join(root, "public/docs") })).toMatchObject({ added: ["faq.pdf"], replaced: ["prices.pdf"], removed: [], unchanged: ["terms.pdf"] });
    expect(json("manifest.json").map((m: { id: number; pdf_path: string }) => [m.id, m.pdf_path])).toEqual([[1, "docs/prices.pdf"], [2, "docs/terms.pdf"], [3, "docs/faq.pdf"]]);
    expect(JSON.stringify(json("pages.json")["1"])).toMatch(/travel/i);
    expect(json("pages.json")["3"].length).toBeGreaterThan(0);
    expect(existsSync(site("prices.pdf"))).toBe(true);
    expect((await load({ from: join(root, "public/docs") })).unchanged).toHaveLength(3);
  });
  it("run on the app's own folder, page text left old by a stopped or index-only run is put right", async () => {
    put("prices.pdf", "price-list-2026.pdf"); put("terms.pdf", "service-terms-and-conditions.pdf"); await load();
    cpSync("public/docs/expenses-and-travel-policy.pdf", site("prices.pdf"));
    const own = { from: join(root, "public/docs") }, index = load; // the index gets the new text, then the run stops before the files are written
    const bad = readFileSync(site("pages.json"), "utf8"), list = readFileSync(site("manifest.json"), "utf8");
    await index(own); writeFileSync(site("pages.json"), bad); writeFileSync(site("manifest.json"), list);
    expect((await load(own)).replaced).toEqual(["prices.pdf"]);
    expect(JSON.stringify(json("pages.json")["1"])).toMatch(/travel/i);
    expect((await load(own)).unchanged).toEqual(["prices.pdf", "terms.pdf"]);
  });
  it("run on the app's own folder, NEW.PDF is renamed to the name it is served under", async () => {
    put("a.pdf", "price-list-2026.pdf"); await load();
    cpSync("public/docs/customer-faq.pdf", site("NEW.PDF"));
    await load({ from: join(root, "public/docs") });
    expect(readdirSync(join(root, "public/docs")).filter((f) => /new/i.test(f))).toEqual(["NEW.pdf"]);
  });
  it("never writes through a link that stands where a PDF goes", async () => {
    writeFileSync(join(root, "mine.txt"), "mine"); mkdirSync(join(root, "public/docs"), { recursive: true }); symlinkSync(join(root, "mine.txt"), site("a.pdf"));
    put("a.pdf", "price-list-2026.pdf"); await load();
    expect(readFileSync(join(root, "mine.txt"), "utf8")).toBe("mine");
  });
  // The retest of 2026-12-30, rows 34 and 41.
  it("leaves nothing of the replaced documents behind, in any file the page serves", async () => {
    cpSync("public/docs", join(root, "public/docs"), { recursive: true });
    put("prices.pdf", "price-list-2026.pdf"); await load();
    expect(json("manifest.json")).toHaveLength(1);
    for (const f of ["pages.json", "geo.json", "boxes.json"]) expect(Object.keys(json(f)), f).toEqual(f === "pages.json" ? [String(json("manifest.json")[0].id)] : []);
  });
  it("a document that is too large stops the run before the first one is sent", async () => {
    put("a.pdf", "price-list-2026.pdf"); writeFileSync(join(folder, "b.pdf"), pdfOf(Array(40_000).fill("The visit fee is explained in this line of a very long page.")));
    await expect(load()).rejects.toThrow(/b\.pdf has too much text.*nothing was changed/s);
    expect(calls).toEqual([]);
  });
  it("names the phone numbers in the documents that no answer will pass on, until they are on the company's list", async () => {
    writeFileSync(join(folder, "contact.pdf"), pdfOf(["Call us on 555-0142-778 to book."]));
    expect((await load()).warnings.join(" ")).toMatch(/"contacts" in config\/company\.json: 555-0142-778/);
    const file = join(root, "config/company.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), contacts: ["555 0142 778"] }));
    expect((await load()).warnings.join(" ")).not.toMatch(/"contacts"/);
  });
  it("--all sends every document again, for a new or emptied index", async () => {
    put("prices.pdf", "price-list-2026.pdf"); await load(); calls = [];
    await load(); expect(calls).toEqual([]);
    expect(await load({ all: true })).toMatchObject({ added: [], replaced: [], unchanged: ["prices.pdf"] });
    expect(calls).toEqual(["PUT 1"]);
  });
  it("a file it cannot read is named, and nothing is touched; what is not a document is passed over", async () => {
    put("prices.pdf", "price-list-2026.pdf"); writeFileSync(join(folder, "._prices.pdf"), "x"); mkdirSync(join(folder, "old.pdf"));
    expect((await load()).added).toEqual(["prices.pdf"]); calls = [];
    writeFileSync(join(folder, "broken.pdf"), "not a pdf");
    await expect(load()).rejects.toThrow(/broken\.pdf.*nothing was changed/s);
    expect(calls).toEqual([]);
  });
  it("a manifest.json that is not in the form is refused in plain words", async () => {
    put("a.pdf", "price-list-2026.pdf");
    const given = async (v: unknown) => { writeFileSync(join(folder, "manifest.json"), typeof v === "string" ? v : JSON.stringify(v)); return load(); };
    for (const v of ["{", {}, [{ title: "A" }], [null], [{ pdf_path: "a.pdf", audience: "partners" }]]) await expect(given(v), JSON.stringify(v)).rejects.toThrow(/manifest\.json/);
    expect(calls).toEqual([]);
    await given([{ pdf_path: "a.pdf", audience: "Staff" }]);
    expect(json("manifest.json")[0].audience).toBe("staff");
  });
  it("never deletes outside the app's own folder, whatever the list says", async () => {
    put("a.pdf", "price-list-2026.pdf"); await load();
    mkdirSync(join(root, "keep")); writeFileSync(join(root, "keep/x.pdf"), "mine");
    writeFileSync(site("manifest.json"), JSON.stringify([...json("manifest.json"), { id: 9, title: "x", pages: 1, pdf_path: "../keep/x.pdf" }]));
    await load();
    expect(existsSync(join(root, "keep/x.pdf"))).toBe(true);
  });
  it("UP.PDF is served as UP.pdf, the ending the server's rule for PDFs knows", async () => {
    put("UP.PDF", "price-list-2026.pdf"); await load();
    expect(json("manifest.json")[0].pdf_path).toBe("docs/UP.pdf");
    expect((await load()).unchanged).toEqual(["UP.pdf"]);
  });
  it("run on this repo's own documents, it changes no file", async () => {
    cpSync("public/docs", join(root, "public/docs"), { recursive: true });
    const before = readFileSync(join(root, "public/index.html"), "utf8");
    const r = await load({ from: join(root, "public/docs") });
    expect([r.added.length, r.warnings]).toEqual([14, []]);
    expect(readFileSync(join(root, "public/index.html"), "utf8")).toBe(before);
    for (const f of ["manifest.json", "pages.json", "geo.json"]) expect(readFileSync(site(f)).equals(readFileSync(`public/docs/${f}`)), f).toBe(true);
    expect((await load({ from: join(root, "public/docs") })).unchanged).toHaveLength(14);
  });
});

it("lines become paragraphs: a full line that does not end a sentence runs on", () => {
  expect(paragraphs("Fees\nThe first thirty minutes of labour are included in\nevery visit.\nA second line that is quite long and closes with a stop.\nNext").map((b) => b.text)).toEqual(["Fees", "The first thirty minutes of labour are included in every visit.", "A second line that is quite long and closes with a stop.", "Next"]);
});

// The independent review of 2026-12-30, finding 10: a client's file with the demo's file name took over the demo's dates, so half its questions lost it.
describe("whom a document is for, after an ingest", () => {
  const entry = () => (json("manifest.json") as { slug: string; applies_from?: string; applies_to?: string }[]).find((m) => m.slug === "customer-faq")!;
  it("stays with an unchanged document, and goes when the words change", async () => {
    cpSync("public/docs/manifest.json", site("manifest.json")); cpSync("public/docs/customer-faq.pdf", site("customer-faq.pdf")); put("customer-faq.pdf", "customer-faq.pdf");
    await load(); expect(entry().applies_from).toBe("2026-01-01");
    put("customer-faq.pdf", "price-list-2026.pdf"); await load();
    expect(entry()).not.toHaveProperty("applies_from"); expect(entry()).not.toHaveProperty("applies_to");
  });
  it("comes from the folder's own list, whose days must be days", async () => {
    put("a.pdf", "customer-faq.pdf");
    const list = (applies_from: string) => writeFileSync(join(folder, "manifest.json"), JSON.stringify([{ id: 1, pdf_path: "a.pdf", applies_to: "homes", applies_from, tag: "For homes" }]));
    list("next year"); await expect(load()).rejects.toThrow(/write the day as 2026-01-31/);
    list("2027-01-01"); await load(); expect((json("manifest.json") as object[])[0]).toMatchObject({ applies_to: "homes", applies_from: "2027-01-01", tag: "For homes" });
  });
});
