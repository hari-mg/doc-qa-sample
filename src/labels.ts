// Which document an excerpt comes from, and which case that document is for ("repairs completed in 2025", "the DW-400 dishwasher"). The list of documents
// (public/docs/manifest.json) says it once per document. Every excerpt carries it to the model, and code, not the model, keeps out a version whose dates do
// not cover the date in the question: a model that is told "2025" can still quote the 2026 rule (measured 2026-12-30, retest rows 30 and 31).
import { rowsForTheDate } from "./tables.ts";
import type { Chunk } from "./types.ts";

export type DocumentInfo = { id: number; title: string; audience?: string; superseded_by?: number | null;
  /** The one case the document's rules are for, in words, when it is not for everyone. */ applies_to?: string;
  /** The first and the last day its rules cover (YYYY-MM-DD), for a document that has versions. */ applies_from?: string; applies_until?: string };

export function labelled(chunks: Chunk[], documents: DocumentInfo[]): Chunk[] {
  const byId = new Map(documents.map((d) => [d.id, d]));
  return chunks.map((c) => {
    const d = byId.get(c.doc_id);
    return d ? { ...c, title: d.title, ...(d.applies_to ? { applies_to: d.applies_to } : {}), ...(d.audience === "staff" ? { staff: true } : {}) } : c;
  });
}

/** "Warranty policy, version 2 (2025), page 1. Only for: repairs completed in 2025." */
export const labelOf = (c: Chunk): string => c.title ? `${c.title}, page ${c.page}.${c.applies_to ? ` Only for: ${c.applies_to}.` : ""}${c.staff ? " Written for staff." : ""}` : "";

type Span = { from: string; until: string };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");
const month = (y: number, m: number): Span => ({ from: `${y}-${two(m)}-01`, until: `${y}-${two(m)}-31` });
const year = (y: number): Span => ({ from: `${y}-01-01`, until: `${y}-12-31` });
const day = (y: number, m: number, d: number): Span => { const at = `${y}-${two(m)}-${two(d)}`; return { from: at, until: at }; };
/** A date is there, and it does not say which rules hold: every version stays. */
const ANY: Span = { from: "0000", until: "9999" };

const REPAIR = /\b(?:re-?pair\w*|fix(?:ed|es|ing)?|fitt?(?:ed|ing)?|put in|install\w*|replac\w*|servic(?:ed|ing)|mend(?:ed|ing)?|chang(?:ed|ing)|visit(?:ed)?|came|job|work(?:ed)?|completed|finished)\b/g;
/** A date said about buying the appliance, or about the customer, is not the day of the repair, unless a repair word stands between them ("the oven I bought in 2019 you repaired in 2025"). */
const ITS_AGE = /\b(?:bought|purchased|buy|built|manufactured|model|owned|customer|member|moved|born)\b/g;
/** These may be either ("had it since 2025", "had it repaired in 2025"), so any repair word before the date settles it. */
const PERHAPS_AGE = /\b(?:made|had|have|got|new|own)\b|\b(?:oven|dishwasher|washer|washing machine|dryer|fridge|freezer|fridge-freezer|hob|cooker|heat pump|appliance|machine) (?:is |was )?(?:from|of)\b/;
const lastAt = (re: RegExp, t: string) => Math.max(-1, ...[...t.matchAll(re)].map((m) => m.index));
function aboutItsAge(before: string): boolean {
  const clause = before.split(/[,;.!?](?= |$)| but | and (?=it |now |i |how |is )/).at(-1)!, repair = lastAt(REPAIR, clause), age = lastAt(ITS_AGE, clause);
  return age > repair || (repair < 0 && PERHAPS_AGE.test(clause));
}

const NUMBERS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const AMOUNT = `\\d{1,3}(?:\\.\\d)?|an?|half an?|(?:a )?couple(?: of)?|(?:a )?few|${NUMBERS.slice(1).join("|")}`;
const amount = (t: string) => t.startsWith("half") ? 0.5 : /^an?$/.test(t) ? 1 : t.includes("couple") ? 2 : t.includes("few") ? 3 : Number(t) || NUMBERS.indexOf(t);

/** The month, or for whole years the year, that long before today. */
function before(today: Date, n: number, unit: string): Span {
  const d = new Date(today);
  if (unit.startsWith("y") && Number.isInteger(n)) return year(d.getUTCFullYear() - n);
  if (unit.startsWith("d")) d.setUTCDate(d.getUTCDate() - n); else if (unit.startsWith("w")) d.setUTCDate(d.getUTCDate() - 7 * n);
  else { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - Math.round(unit.startsWith("y") ? 12 * n : n)); }
  return month(d.getUTCFullYear(), d.getUTCMonth() + 1);
}
const AGO = new RegExp(`\\b(${AMOUNT}) (days?|weeks?|months?|years?) ago\\b`, "gi");
/** "14 months ago" with its date, for the model: it said that a repair of 14 months ago was not one of 2025 (third test). */
export function agoInWords(question: string, today: Date): string {
  return [...question.replace(/\s+/g, " ").matchAll(AGO)].map((m) => {
    const s = before(today, amount(m[1]!.toLowerCase()), m[2]!.toLowerCase()), whole = s.from.endsWith("-01-01") && s.until.endsWith("-12-31");
    return ` "${m[0]}" was in ${whole ? s.from.slice(0, 4) : new Date(`${s.from}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}.`;
  }).join("");
}

/** The days a question speaks of: "in March 2025", "14.03.2025", "before January 2026", "three months ago". Empty when it names none; every day when it names one that does not say which year's rules hold. */
export function datesIn(question: string, today: Date): Span[] {
  const q = question.toLowerCase().replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " "), y = today.getUTCFullYear(), m = today.getUTCMonth() + 1;
  const out: Span[] = [], read: [number, number][] = [];
  /** Each piece of the question is read once, by the first pattern that knows it. */
  const add = (re: RegExp, make: (a: string[]) => Span | null) => {
    for (const a of q.matchAll(re)) {
      const from = a.index, to = from + a[0].length;
      if (read.some(([f, t]) => from < t && to > f)) continue;
      const s = make(a as unknown as string[]);
      if (!s) continue;
      read.push([from, to]);
      const before = q.slice(0, from);
      if (aboutItsAge(before)) continue;
      const side = /\b(on or )?(before|until|till|after|since)(?: the)?(?: (?:end|start) of)? $/.exec(before);
      if (!side || s === ANY) out.push(s);
      else if (side[2] === "since") out.push(ANY); // "it leaks since 2025" says nothing about the day of the repair
      else if (side[2] === "after") out.push({ from: side[1] ? s.from : `${s.until}~`, until: "9999" }); // "~" sorts after the day itself
      else out.push({ from: "0000", until: side[1] || side[2] !== "before" ? s.until : `${s.from.slice(0, -1)}${String.fromCharCode(s.from.charCodeAt(s.from.length - 1) - 1)}~` });
    }
  };
  const ago = (n: number, unit: string): Span => before(today, n, unit);
  const names = MONTHS.map((x) => `${x}[a-z]*`).join("|"), monthOf = (t: string) => MONTHS.indexOf(t.slice(0, 3)) + 1, full = (t: string) => (t.length === 2 ? 2000 + Number(t) : Number(t));
  const Y = "(?:19|20)\\d\\d";
  // Days and months in figures. 03/04/2025 may be March or April: the year is what counts.
  add(new RegExp(`(?<![\\d$-])(${Y})-(\\d\\d)(?:-(\\d\\d))?(?![\\d-])`, "g"), (a) => (a[3] ? day(Number(a[1]), Number(a[2]), Number(a[3])) : month(Number(a[1]), Number(a[2]))));
  add(new RegExp(`(?<![\\d$./-])(\\d{1,2})([./-])(\\d{1,2})\\2(${Y}|\\d\\d)(?![\\d]|[./-]\\d)`, "g"), (a) => { const [p, r, yy] = [Number(a[1]), Number(a[3]), full(a[4]!)]; return p > 31 || r > 31 || (p > 12 && r > 12) ? null : p > 12 ? day(yy, r, p) : r > 12 ? day(yy, p, r) : year(yy); });
  add(new RegExp(`(?<![\\d$./-])(\\d{1,2})[./](${Y})(?!\\d)`, "g"), (a) => (Number(a[1]) >= 1 && Number(a[1]) <= 12 ? month(Number(a[2]), Number(a[1])) : null));
  // Months by name.
  add(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${names})\\.?,? (${Y})\\b`, "g"), (a) => day(Number(a[3]), monthOf(a[2]!), Number(a[1])));
  add(new RegExp(`\\b(${names})\\.? (?:(\\d{1,2})(?:st|nd|rd|th)?,? )?(${Y})\\b`, "g"), (a) => (a[2] ? day(Number(a[3]), monthOf(a[1]!), Number(a[2])) : month(Number(a[3]), monthOf(a[1]!))));
  // A year by itself: not a price, a part of a model number, or an amount ("2000 watt").
  add(new RegExp(`(?<![\\d$€£.,/]|(?<!\\b(?:mid|early|late))-)(${Y})(?![\\d%]|[.,-]\\d| ?(?:w|watts?|kw|btu|rpm|volts?|v|usd|sgd|dollars?|ml|litres?|liters?|hours?|km|miles|square|sq)\\b)`, "g"), (a) => year(Number(a[1])));
  // Said from today.
  add(new RegExp(`\\b(?:(an?|one) (year|month) and a half|(${NUMBERS.slice(1).join("|")}) and a half (year|month)s?) ago\\b`, "g"), (a) => ago((a[3] ? amount(a[3]) : 1) + 0.5, (a[2] ?? a[4])!));
  add(AGO, (a) => ago(amount(a[1]!), a[2]!));
  add(/\byesterday\b|\blast week\b/g, (a) => ago(a[0] === "yesterday" ? 1 : 7, "days"));
  add(/\blast year\b/g, () => year(y - 1));
  add(/\bthis year\b/g, () => year(y));
  add(/\b(last|this) month\b/g, (a) => ago(a[1] === "last" ? 1 : 0, "months"));
  // A month without a year is the latest one; "last December" said in December is not.
  add(new RegExp(`\\b(?:in|since|from|last|this) (${names})\\b(?! \\d)`, "g"), (a) => { if (!/^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/.test(a[1]!)) return null; const n = monthOf(a[1]!), back = n > m || (n === m && a[0]!.startsWith("last")); return month(back ? y - 1 : y, n); });
  add(/\b(?:ago|(?:last|this) (?:spring|summer|autumn|fall|winter)|a while back|(?:last|over|at|for) christmas)\b/g, () => ANY);
  // "in March, 2025" is also read as "2025": the narrower one says it. An unclear date beside a clear one adds nothing.
  return out.filter((s) => !out.some((o) => o !== s && o.from >= s.from && o.until <= s.until && (o.from !== s.from || o.until !== s.until)));
}

/** A repair of ours that is over, in the languages visitors write in most: "you fitted", "repair finished", "my 2024 repair". Another company's work and "it needs a repair" are not. */
const DONE = "(?:repaired|fixed|fitted|replaced|installed|serviced|mended|changed|put in|came|visited|did)";
const OURS = new RegExp(`\\b(?:you|your (?:man|men|guys?|people|team|technicians?|engineers?))(?: (?:guys|have|had|has|already|also|just|only|once|last))* ${DONE}\\b|\\b${DONE} by you\\b|\\brepairs? (?:(?:was|were|got) )?(?:done|made|finished|completed|from|in)\\b|\\b(?:19|20)\\d\\d repair\\b|(?<!\\p{L})(?:reparatur|reparaci[oó]n|réparation|riparazione)(?!\\p{L})`, "iu");
/** Words that make it unclear whose repair, or which one, the question is about. */
const UNCLEAR = new RegExp(`${ITS_AGE.source}|\\b(?:new|next|another|other|different) (?:repair|one|company|firm|technician)\\b|\\bneeds? (?:a |to be )?repair|\\bif (?:you|we|i)\\b|\\bby (?!you\\b|your\\b|brightnook\\b)|\\b${DONE} (?:it |that |this |my \\w+ )?again\\b|\\b(?:today|now|nowadays|currently)\\b|\\bdo you (?:give|offer)\\b`, "i");
const DAY = `(?:(?:\\w+ ){0,3}(?:19|20)\\d\\d|(?:\\w+ ){1,4}ago|yesterday|(?:last|this) \\w+|in \\p{L}+)`;
/** The day it broke again, and the year of the machine ("my 2018 Bosch dishwasher", not "in march 2024 for the fridge"): neither is the day of the repair. */
const NOT_ITS_DAY = [new RegExp(`\\b(?:failed|fails|broke|broken|stopped|died|leak(?:s|ed|ing)|went|gone|cracked|split)\\b(?: (?:again|down|working|off|out))*,? ${DAY}\\b`, "giu"), /\b(?:19|20)\d\d (?:(?!(?:for|in|to|on|at|from|of|and|the|my|our|your|his|her|their)\b)\p{L}+ ){0,2}(?:oven|dishwasher|washer|washing machine|dryer|fridge|freezer|hob|cooker|heat pump|appliance|machine)s?\b/giu];
/** The days of our own repair, when the question tells them plainly; otherwise none, and every version stays. */
export function repairDates(question: string, today: Date): Span[] {
  const q = question.replace(/\s+/g, " ");
  if (!OURS.test(q) || UNCLEAR.test(q)) return [];
  const spans = datesIn(NOT_ITS_DAY.reduce((t, r) => t.replace(r, " "), q), today);
  return spans.includes(ANY) ? [] : spans;
}

/** Asks about the versions themselves, so all of them are needed. A pump that was changed in 2025 is a repair, not a question about versions. */
const RULES = "(?:polic(?:y|ies)|rules?|warrant(?:y|ies)|terms|cover(?:age)?|prices?|fees?|price list)";
const COMPARES = new RegExp(`\\bversions?\\b|\\bcompare[ds]?\\b|\\bdifferences?\\b|\\bdifferent (?:from|to|than|${RULES})\\b|\\bused to (?:be|cover|cost|say|last)\\b|\\bbefore the change\\b|\\bwhat(?:'s| has| is| have)?(?: been)? (?:changed|new|different)\\b|\\bchang(?:e|es|ed|ing) (?:to |in |of )?(?:the |your |its )?${RULES}\\b|\\b${RULES}(?: has| have)?(?: been)? chang(?:e|es|ed|ing)\\b|\\b(?:old|older|new|newer|previous|earlier|both) ${RULES}\\b`, "i");

/** "14 or 30 days", "14 days, or is it 30?", "90 days or a year": a question that names two terms to choose from may name one of each version (third test, row 49). */
const TENS = ["thirty", "sixty", "ninety"], COUNT = `(\\d{1,3}|an?|${[...NUMBERS.slice(1), ...TENS].join("|")})`, UNIT = "(?:[ -](?:business |working )?(day|week|month|year)s?)?";
const CHOICE = new RegExp(`\\b${COUNT}${UNIT}(?:,? (?:or|vs\\.?|versus) |/)(?:is it |for )?${COUNT}${UNIT}\\b(?! (?:old|ago)\\b)`, "gi");
/** The ways a page may print a term: two weeks is also 14 days, and a year is 12 months. */
function printedAs(count: string, unit: string): RegExp {
  const n = TENS.includes(count) ? 30 * (TENS.indexOf(count) + 1) : amount(count), ways: [number, string][] = [[n, unit], ...(unit === "week" ? [[7 * n, "day"] as [number, string]] : []), ...(unit === "year" ? [[12 * n, "month"] as [number, string]] : [])];
  return new RegExp(`\\b(?:${ways.map(([k, u]) => `${k}[ -](?:business |working )?${u}`).join("|")})s?\\b`, "i");
}
/** Whether the question chooses between a term of the replaced version and a term of the one that replaced it. Any other two figures ("broken for 2 or 3 weeks") choose no version, and a version that prints both ("one year or two?") answers alone. */
function choosesBetween(question: string, old: string, current: string): boolean {
  return [...question.toLowerCase().matchAll(CHOICE)].some((m) => {
    const [a, b] = [m[2] ?? m[4], m[4] ?? m[2]];
    if (!a || !b) return false;
    const [x, y] = [printedAs(m[1]!, a), printedAs(m[3]!, b)];
    return !(x.test(current) && y.test(current)) && ((x.test(old) && y.test(current)) || (y.test(old) && x.test(current)));
  });
}

/** The same, over the excerpts that were found: two versions among them print the two figures. */
export function asksWhichOfTwo(question: string, chunks: Chunk[]): boolean {
  const versions = new Map<number, string>();
  for (const c of chunks) if (c.applies_to) versions.set(c.doc_id, `${versions.get(c.doc_id) ?? ""} ${c.text}`);
  const texts = [...versions.values()];
  return texts.some((a, i) => texts.slice(i + 1).some((b) => choosesBetween(question, a, b) || choosesBetween(question, b, a)));
}

/**
 * The excerpts of the documents that can hold for this question. A document with dates stays when they cover a date in the question. With no date in it, a
 * replaced version goes, unless the question chooses between a term of its own and one of the version that replaced it. When our repair is older than every dated document (2024), all stay.
 */
export function forTheCase(question: string, chunks: Chunk[], documents: DocumentInfo[], today: Date): Chunk[] {
  const dated = documents.filter((d) => d.applies_from || d.applies_until);
  if (dated.length === 0 || COMPARES.test(question)) return chunks;
  const spans = datesIn(question, today);
  const covers = (d: DocumentInfo) => spans.some((s) => s.until >= (d.applies_from ?? "") && s.from <= (d.applies_until ?? "9999"));
  // Our repair is older than every version: nothing is dropped, the page with the row for that date is always found, and the model is pointed to the row of a table that says what held then (`rowsForTheDate`; question T2, 2026-12-30). Reading
  // which repair a question means is too uncertain to take pages away for it, and the day it broke again ("fitted in 2024, failed last week") must not leave today's rules alone.
  const repairs = repairDates(question, today), older = (s: Span) => !dated.some((d) => s.until >= (d.applies_from ?? "") && s.from <= (d.applies_until ?? "9999"));
  if (repairs.length > 0 && repairs.every(older)) return chunks.map((c) => (rowsForTheDate(question, [c], today).length > 0 ? { ...c, needed: true } : c));
  if (spans.length > 0 && !dated.some(covers)) return chunks;
  const textOf = (id?: number | null) => chunks.filter((c) => c.doc_id === id).map((c) => c.text).join(" ");
  const asked = (d: DocumentInfo) => choosesBetween(question, textOf(d.id), textOf(d.superseded_by));
  const out = new Set(dated.filter((d) => (spans.length > 0 ? !covers(d) : !!d.superseded_by && !asked(d))).map((d) => d.id));
  return chunks.filter((c) => !out.has(c.doc_id));
}
