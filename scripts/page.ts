// Writes the company's name, its first words and the document counts into public/index.html, from config/company.json and public/docs/manifest.json.
// The page holds them as plain text, so the first view is right before any script has run; `npm run ingest` calls this, and test/unit/page.test.ts fails when the page and the settings disagree.
export type Company = { name: string; about: string; wordmark: string[]; made_up?: boolean; /** What the documents are about, for a question that found nothing. */ covers: string; heading: string; first_question: string; source_of_answers: string; address: string; /** Its own phone numbers and addresses, the only ones an answer may pass on. */ contacts?: string[]; /** One sentence of the company's own, shown wherever there is no answer. */ safety_short?: string; /** What a visitor in danger reads first. A line that stands on a page names it, and the page links to it. */ safety: Record<string, { doc_id?: number; page?: number; text: string }> };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function fillPage(html: string, c: Company, docs: { pages: number; id?: number; title?: string }[], /** Is the danger line printed on the page the settings name? Another company's documents may use the same numbers. */ printed: (line: { doc_id?: number; page?: number; text: string }) => boolean = () => true): string {
  const [first = c.name, second = ""] = c.wordmark, short = first + second, sample = c.made_up ? " (sample project)" : "";
  const documents = count(docs.length, "document"), pages = count(docs.reduce((s, d) => s + d.pages, 0), "page"), madeUp = c.made_up ? "made-up " : "";
  const meta = (key: string, value: string, attr = "property") => `<meta ${attr}="${key}" content="${esc(value)}">`;
  const line = c.safety?.danger, page = docs.find((d) => d.id !== undefined && d.id === line?.doc_id && (line.page ?? Infinity) <= d.pages && printed(line));
  const safety = !c.safety_short ? "" : ` data-safety="${esc(c.safety_short)}"${line && page ? ` data-safety-source="${esc(`${page.title}, page ${line.page}`)}" data-safety-href="${esc(`/documents/${line.doc_id}/${line.page}?hl=${encodeURIComponent(line.text)}`)}"` : ""}`;
  const head = [
    `<title>${esc(`Document Q&A with page citations${c.made_up ? sample : `: ${c.name}`}`)}</title>`,
    meta("description", `${c.made_up ? "A sample project with made-up data: ask" : "Ask"} questions about ${docs.length} ${madeUp}document${docs.length === 1 ? "" : "s"} and get answers that cite the exact page.`, "name"),
    meta("og:type", "website"),
    meta("og:site_name", `${short} Q&A${sample}`),
    meta("og:title", `Ask ${documents} a question, get the exact page`),
    meta("og:description", `${c.made_up ? "A working sample with made-up data. " : ""}Every answer quotes its source, and each quote is checked against the page before it is shown.`),
    meta("og:url", `${c.address}/`),
    meta("og:image", `${c.address}/share.png`), meta("og:image:width", "1200"), meta("og:image:height", "630"),
    meta("og:image:alt", c.made_up ? `The ${short} warranty policy with the quoted line marked in yellow, beside the words: Ask ${documents}. Get the exact page.` : `Ask ${documents}. Get the exact page.`),
    meta("apple-mobile-web-app-title", short, "name"),
  ].join("\n");
  const fill: Record<string, string> = {
    wordmark: `<span class="sw">${esc(first)}</span>${esc(second)}`,
    heading: esc(c.heading),
    help: esc(`Answers come from the ${documents} (${pages}) of ${c.source_of_answers}. Every answer shows its source page.`),
  };
  const swap = (s: string, pattern: RegExp, to: (m: RegExpExecArray) => string, what: string): string => {
    let hits = 0;
    const out = s.replace(new RegExp(pattern, "g"), (...a) => { hits++; return to(a as unknown as RegExpExecArray); });
    if (hits === 0) throw new Error(`public/index.html has no place for the ${what}`);
    return out;
  };
  let out = swap(html, /(<!-- Written by [^>]*-->\n)[\s\S]*?(\n<!-- End of the written part\. -->)/, (m) => `${m[1]}${head}${m[2]}`, "head");
  out = swap(out, /<html lang="en" data-documents="\d+"[^>]*>/, () => `<html lang="en" data-documents="${docs.length}" data-made-up="${!!c.made_up}" data-covers="${esc(c.covers)}"${safety}>`, "count");
  out = swap(out, /(<aside class="sample-banner"[^>]*?)( hidden)?>/, (m) => `${m[1]}${c.made_up ? "" : " hidden"}>`, "sample line");
  out = swap(out, /(<textarea id="first-q"[^>]* placeholder=")[^"]*"/, (m) => `${m[1]}${esc(c.first_question)}"`, "first question");
  // The wordmark holds one element of its own, the rest is plain text up to the next tag.
  out = swap(out, /(data-fill="wordmark">)<span class="sw">[^<]*<\/span>[^<]*/, (m) => `${m[1]}${fill.wordmark}`, "name");
  for (const key of ["heading", "help"]) out = swap(out, new RegExp(`(data-fill="${key}">)[^<]*`), (m) => `${m[1]}${fill[key]}`, key);
  return swap(out, /(data-fill="unreal">)( ?)[^<]*/, (m) => `${m[1]}${m[2]}${c.made_up ? esc(`${c.name} is not a real company.`) : ""}`, "company line");
}

/** The name and the icon an Android phone gives the page on its home screen. */
export const webManifest = (c: Company): string => JSON.stringify({
  name: `${c.wordmark.join("")} Q&A`, short_name: c.wordmark.join(""), start_url: "/", display: "browser", background_color: "#FFD43B", theme_color: "#FFD43B",
  icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any maskable" })),
}, null, 2) + "\n";
