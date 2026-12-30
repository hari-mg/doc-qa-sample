// The verify module (SPEC 3.1 step 6): the same code runs in the Worker and in the harness.
import { asksForSecrets, factsNotIn, isHeading, isLeadIn } from "./facts.ts";
import { wrongColumn } from "./tables.ts";
import type { Chunk, ModelAnswer, PageText, VerifiedAnswer, VerifiedCitation } from "./types.ts";

/**
 * Whitespace and case are normalised before a quote is compared with its page. PDF text extraction can leave a
 * space after a line-end hyphen ("call- out"), so that artefact is removed on both sides.
 */
export function quoteAppearsOnPage(quote: string, pageText: string): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/\s+/g, " ").replace(/- /g, "-").trim();
  const q = flat(quote);
  // A one-letter or one-word "quote" appears on every page and proves nothing. The floor is a judgment: "12 months" (9 characters, 2 words) passes; "e" and "the" do not.
  if (q.length < MIN_QUOTE_CHARS || q.split(" ").length < MIN_QUOTE_WORDS) return false;
  return flat(pageText).includes(q);
}
export const MIN_QUOTE_CHARS = 8;
export const MIN_QUOTE_WORDS = 2;

const WORD = /[\p{L}\p{N}]+(?:[.,'’:/-][\p{L}\p{N}]+)*/gu;
const wordsOf = (t: string) => [...t.matchAll(WORD)].map((m) => ({ word: m[0].toLowerCase().replace(/’/g, "'"), from: m.index, to: m.index + m[0].length }));
/**
 * The same words in the same order, whatever stands between them: a model that ends a table cell with a full stop, or puts a comma after a heading, has still quoted the page.
 * What is shown is the page's own piece of text, never the model's copy of it. Null when the words are not there.
 */
export function pageWords(quote: string, pageText: string): string | null {
  const page = pageText.replace(/- (?=\p{Ll})/gu, (m, at: number, s: string) => (/\p{L}/u.test(s[at - 1] ?? "") ? "-" : m));
  const q = wordsOf(quote.replace(/- (?=\p{Ll})/gu, "-")), p = wordsOf(page);
  if (q.length < MIN_QUOTE_WORDS || quote.trim().length < MIN_QUOTE_CHARS) return null;
  for (let i = 0; i + q.length <= p.length; i++) {
    if (!q.every((w, k) => w.word === p[i + k]!.word)) continue;
    const from = p[i]!.from, to = p[i + q.length - 1]!.to;
    // With them go a minus or a currency sign before the first figure, and what closes the last word: a percent sign, a full stop, and a bracket that these words opened.
    const sign = /(?:(?<=^|[\s(])[-−–][$€£]?|[$€£])$/.exec(page.slice(0, from))?.[0] ?? "", words = page.slice(from, to), end = /^(?:%|\)|[.!?](?= |$))+/.exec(page.slice(to))?.[0] ?? "";
    const opened = words.split("(").length > words.split(")").length;
    return (/^\d/.test(words) ? sign : "") + words + (opened ? end : end.replace(/\)/g, ""));
  }
  return null;
}

/** The words of a page row that starts with a code ("E04 Leak detected ... Close the tap at once"): what to do for safety must come with what the code means. */
const SAFETY = /\b(?:stop and call|keep away|close the (?:water )?tap|switch (?:it |the \w+ )?off|do not (?:use|touch|top up|chip)|leave the)\b/i;
export function safetyOfRow(code: string, text: string, title?: string): string[] {
  const at = text.search(new RegExp(`\\b${code}\\b(?= [A-Z])`));
  if (at < 0) return [];
  const rest = text.slice(at + code.length), ends = [rest.search(/ [A-Z]{1,2}\d{1,3} [A-Z]/), title ? rest.indexOf(` ${title}`) : -1, rest.search(/ Page \d+ of \d+/), rest.search(/ If the display /)].filter((n) => n >= 0), next = Math.min(...ends);
  // A cell carries no full stop at its end, so an instruction also starts at its own capital letter.
  return (ends.length === 0 ? rest : rest.slice(0, next)).split(/(?<=[.!?]) |(?<=[^,] )(?=(?:Stop and|Keep away|Close the|Switch|Do not|Leave the|Keep the)\b)/).map((s) => s.trim()).filter((s) => SAFETY.test(s) && !/^If\b/.test(s));
}

/** The words of a quote that name nothing by themselves: an amount, a unit, a yes or a no. "12 months" is on the page, and does not say of what. */
const VALUE_ONLY = /^(?:[\d.,:$€£%()+/-]+|(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|usd|sgd|dollars?|per|an?|the|and|or|to|up|from|of|for|at|about|only|not|no|non|yes|covered|included|excluded|nothing|free|none|am|pm|business|working|calendar|one|two|three|four|five|six|seven|eight|nine|ten|twelve))$/i;
export const isValueOnly = (quote: string): boolean => quote.trim().split(/\s+/).every((w) => VALUE_ONLY.test(w.replace(/[.,;:!?]+$/, "") || w));

/**
 * A quote that was shortened with "...", or that puts two rows of a table on two lines, is checked, and shown, as the pieces it was made of; a piece too short to prove anything is left out.
 * Null when a piece is only a value ("Labour (our work) ... 12 months"): the name of one row and the figure of another are both on the page, and say nothing together.
 */
function piecesOf(quote: string, at: RegExp): string[] | null {
  const pieces = quote.split(at).map((q) => q.replace(/^[;,.:\s]+/, "").replace(/[;,\s]+$/, "")).filter(Boolean);
  if (pieces.length <= 1) return [quote];
  const long = pieces.filter((q) => q.length >= MIN_QUOTE_CHARS && q.split(/\s+/).length >= MIN_QUOTE_WORDS);
  return pieces.some(isValueOnly) ? null : long.length > 0 ? long : [quote];
}

/** What a row tells the person to do, one kind each, so "close the tap and switch off at the breaker" is two things. */
const KINDS = [/\bstop\b.{0,20}\bcall\b|\bcall (?:us|brightnook)\b/, /\bkeep away\b/, /\bclos(?:e|ing) (?:the )?(?:water )?tap\b|\bturn (?:the )?(?:water )?(?:tap )?off (?:the )?(?:water|tap)\b/, /\b(?:switch|turn)(?:ing)?\b.{0,20}\boff\b/, /\bdo(?: not|n't) (?:use|touch|top up|chip)\b/, /\bleave the\b/];
const saidIn = (instruction: string, said: string): boolean => { const s = instruction.toLowerCase(), kinds = KINDS.filter((k) => k.test(s)); return kinds.length > 0 ? kinds.every((k) => k.test(said)) : said.includes(s); };
/**
 * Adds, word for word from the page, what a code's row says to do for safety when the answer is about that code and leaves it out (retest row 34).
 * The code may stand in the quote, in the answer or only in the question. Done last, after every check, so nothing can take it out again.
 */
export function withSafetyWords(answer: VerifiedAnswer, chunks: Chunk[], question = ""): VerifiedAnswer {
  const CODE = /\b[A-Z]{1,2}\d{1,3}\b/g, codesIn = (t: string) => t.match(CODE) ?? [];
  const byId = new Map(chunks.map((c) => [c.id, c])), said = answer.parts.map((p) => p.text).join(" ").toLowerCase(), done = new Set<string>();
  const parts = answer.parts.flatMap((part) => {
    const added: VerifiedAnswer["parts"] = [];
    for (const c of part.citations) for (const code of new Set([...codesIn(c.quote).slice(0, 1), ...codesIn(part.text), ...codesIn(question.toUpperCase())])) {
      const chunk = byId.get(c.chunk_id);
      if (!chunk || done.has(code)) continue;
      const row = safetyOfRow(code, chunk.text, chunk.title);
      if (row.length === 0) continue;
      done.add(code);
      const left = row.filter((s) => !saidIn(s, said));
      if (left.length > 0) added.push({ text: left.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(" "), citations: left.map((quote) => ({ ...c, quote })) });
    }
    return [part, ...added];
  });
  return { ...answer, parts };
}

/** The same point said twice, once for each page that prints it, is shown once, in its fuller wording and with every source (third test: "90 days" three times). Two that differ in a figure or a word both stay. */
export function withoutRepeats(answer: VerifiedAnswer): VerifiedAnswer {
  const words = (t: string) => wordsOf(t).map((w) => w.word).filter((w) => w !== "the"), inside = (a: string[], b: string[]) => b.some((_, i) => a.length > 0 && a.every((w, k) => w === b[i + k]));
  const parts: VerifiedAnswer["parts"] = [];
  for (const part of answer.parts) {
    const at = parts.findIndex((p) => inside(words(part.text), words(p.text)) || inside(words(p.text), words(part.text)));
    if (at < 0) { parts.push(part); continue; }
    const same = parts[at]!, more = part.citations.filter((c) => !same.citations.some((x) => x.chunk_id === c.chunk_id && x.quote === c.quote));
    parts[at] = { text: words(part.text).length > words(same.text).length ? part.text : same.text, citations: [...same.citations, ...more] };
  }
  return { ...answer, parts };
}

/** A sentence about what the documents do not hold. The model saw a few passages, not the documents, so nobody can check it, and it has been wrong (third test, row 49). */
const SOURCES = "(?:the|these|those|our) (?:\\w+ ){0,2}?(?:documents?|excerpts?|pages?)", TELLS = "(?:list|mention|say|state|show|give|include|specify|provide|contain|cover|name|tell)";
const SAYS_NOTHING = new RegExp([
  `\\b${SOURCES}\\b[^.]{0,20}\\b(?:do(?:es)?(?: not|n't)|never) (?:\\w+ )?${TELLS}\\b`, `\\b${SOURCES}\\b[^.]{0,20}\\bsays? nothing\\b`, `\\bnone of ${SOURCES}\\b`,
  `\\bno (?:\\w+ )?(?:information|details?|mention|price|figure)\\b[^.]{0,30}\\bin ${SOURCES}\\b`, `\\bnot (?:\\w+ )?(?:listed|mentioned|stated|specified|given|included|found|shown) in ${SOURCES}\\b`,
  `\\b(?:could|can)(?: ?not|n't) find\\b[^.]{0,60}\\bin ${SOURCES}\\b`].join("|"), "i");
/** A condition ("If the documents do not show ...", "Parts that are not listed in ...") is a rule, not a report of what was read. */
const CONDITION = /\b(?:if|when|unless|where|(?:that|which) (?:is|are))\b/i;
const saysNothing = (text: string): boolean => text.replace(/’/g, "'").split(/(?<=[.!?]) /).some((s) => { const m = SAYS_NOTHING.exec(s); return m !== null && !CONDITION.test(s.slice(0, m.index)); });

/**
 * Drops every citation whose chunk is unknown, whose quote is not on the cited page or only introduces what follows, then every part left without a citation,
 * with a figure its quotes do not show (src/facts.ts), or that asks for a card number or a password. What was dropped is reported, never hidden.
 */
export function verifyAnswer(raw: ModelAnswer, chunks: Chunk[], pages: PageText[], question = "", contacts: string[] = []): VerifiedAnswer {
  // A refusal or a hand-off carries no model text to the visitor: the words come from the app, never from the model.
  if (raw.status !== "answered") return { status: raw.status, parts: [], dropped: raw.parts.length, problems: [], ...(raw.status === "handoff" ? { reason: raw.reason ?? "other" } : {}) };
  const chunkById = new Map(chunks.map((c) => [c.id, c]));
  const pageText = new Map(pages.map((p) => [`${p.doc_id}:${p.page}`, p.text]));
  const parts: VerifiedAnswer["parts"] = [];
  const problems: VerifiedAnswer["problems"] = [];
  for (const part of raw.parts) {
    const citations: VerifiedCitation[] = [];
    let why = "it has no quote";
    for (const c of part.citations) {
      const chunk = chunkById.get(c.chunk_id);
      const text = chunk ? pageText.get(`${chunk.doc_id}:${chunk.page}`) : undefined;
      if (!chunk || text === undefined) why = `there is no excerpt ${c.chunk_id}`;
      else {
        const onPage = (q: string) => (quoteAppearsOnPage(q, text) ? q : pageWords(q, text) ?? q);
        const cut = piecesOf(c.quote, /\s*(?:\.{3,}|…)\s*/)?.map(onPage) ?? null, whole = cut?.every((q) => quoteAppearsOnPage(q, text));
        const lines = whole ? cut : cut?.map((q) => (quoteAppearsOnPage(q, text) ? [q] : piecesOf(q, /\s*\n\s*/))) ?? null, pieces = lines === null || lines.some((x) => x === null) ? null : (lines as (string | string[])[]).flat().map(onPage);
        if (pieces === null) { why = `the quote "${c.quote.replace(/\s+/g, " ")}" joins words from different places: quote one whole line, with its name and its figure`; continue; }
        const missing = pieces.find((q) => !quoteAppearsOnPage(q, text));
        const solid = pieces.filter((q) => !isLeadIn(q, text) && !isHeading(q, chunk.heading));
        if (missing !== undefined && wordsOf(missing).length < MIN_QUOTE_WORDS) why = `the quote "${missing}" is too short to show anything: quote the whole line it stands in`;
        else if (missing !== undefined) why = `the quote "${missing}" is not in excerpt ${c.chunk_id} word for word as one unbroken run`;
        else if (pieces.every(isValueOnly)) why = `the quote "${c.quote}" does not say what it is about: quote the whole line it stands in`;
        else if (solid.length === 0) why = `the quote "${c.quote}" is only a heading, a question or a line that introduces what follows: quote the words that state the point`;
        else for (const quote of solid) citations.push({ chunk_id: chunk.id, doc_id: chunk.doc_id, page: chunk.page, quote, verified: true });
      }
    }
    if (citations.length === 0) { problems.push({ text: part.text, why }); continue; }
    if (asksForSecrets(part.text)) { problems.push({ text: part.text, why: "it asks for a card number, a password or a code, which no answer may do" }); continue; }
    if (saysNothing(part.text) && !citations.some((c) => saysNothing(c.quote))) { problems.push({ text: part.text, why: "it tells the person what the documents do not say, which cannot be checked: leave that out and set \"partial\"" }); continue; }
    const cited = new Set(citations.map((c) => c.doc_id));
    const unshown = factsNotIn(part.text, citations.map((c) => c.quote), { question, titles: chunks.filter((c) => cited.has(c.doc_id)).flatMap((c) => [c.heading, c.title ?? "", c.applies_to ?? ""]), sameDocument: pages.filter((p) => cited.has(p.doc_id)).map((p) => p.text), contacts });
    if (unshown.length > 0) { problems.push({ text: part.text, why: `its quotes do not show ${unshown.map((x) => `"${x}"`).join(", ")}, so leave ${unshown.length > 1 ? "those" : "that"} out or add the quote that prints ${unshown.length > 1 ? "them" : "it"}` }); continue; }
    const swapped = wrongColumn(part.text, citations.map((c) => ({ quote: c.quote, pageText: pageText.get(`${c.doc_id}:${c.page}`)! })));
    if (swapped) { problems.push({ text: part.text, why: swapped }); continue; }
    parts.push({ text: part.text, citations });
  }
  // No citation, no answer (Copilot Studio's rule). It is not "not in the documents" either: the pages may well hold it (finding 23).
  if (parts.length === 0) return { status: "unchecked", parts, dropped: problems.length, problems };
  return { status: "answered", parts, dropped: problems.length, problems, ...(raw.partial ? { partial: true } : {}), ...(raw.short ? { short: true } : {}) };
}
