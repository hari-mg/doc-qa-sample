// Working something out (audit of 31 Dec, A1; designed again the same day, after the first form threw away right answers). Claude writes each step as fields: what is done, each figure in a plain form
// with the words it comes from, and the result. This code looks for those words, checks that they can mean the figure (src/figures.ts), and does the sum again. "Cannot be read" and "is wrong" are two
// outcomes: the first says which form is needed. What it cannot see is a right sum of the wrong things; the visitor reads the sum beside the answer.
import { figuresShown } from "./facts.ts";
import { flat, inWords, isEdge, isEnglish, mayMean, readFigure, unitOf, unitsIn, waysToSay, weekdayOf, wordsFit, type Kind, type Value } from "./figures.ts";

export const STEPS = ["+", "-", "×", "÷", "to", "round up"] as const;
export type Step = { do: string; figures: { is: string; from: string }[]; gives: string };
export type SumFrom = { /** What gives a figure: this point's quotes, those of the points above it, and the names of their documents. */ quotes: string[]; /** All that the company's pages in hand say. */ pages?: string; question: string; today: Date; /** Results of the steps before this one in the same answer. */ before: Value[] };
export type Checked = { ok: true; /** "50% of $119 = $59.50", as the page shows it; empty for rounding to the cent. */ shown: string; /** The figures it was done with, each one given. */ used: Value[]; /** It starts from the first or last day of a month the visitor named without a day. */ limit?: true; result: Value; /** Its figures and its result, in every plain way to write them. */ ways: string[]; days: string[] }
  | { ok: false; /** `unread`: the form is not known. `strange`: nobody gave this figure. `wrong`: the sum does not give that. */ what: "unread" | "strange" | "wrong"; why: string; };

/** What kind of result a point was to give: that of its last step. */
export const kindOf = (steps: Step[] | undefined, today: Date): Kind | undefined => readFigure(steps?.at(-1)?.gives ?? "", today)?.kind;

const DAY = 86_400_000, WEEK = 10_080, SIZE: Record<string, number> = { minute: 1, hour: 60, day: 1440, week: WEEK, month: 1, year: 12 };
/** What turns one unit into another: it says nothing about the company, and counts only as a change of unit. */
const UNITS = new Set([7, 12, 24, 52, 60, 100, 365]);
type Worked = Value & { /** One thing as a part of another: 0.25 is also 25%. */ ratio?: true; /** The two days a length of time lies between. */ span?: [number, number]; /** The same length, when only its unit was changed. */ same?: Value; /** A part or a multiple of a length. */ part?: true };
const isLength = (v: Value) => v.kind === "time" || v.kind === "months" || v.kind === "business";
const isYear = (v: Value) => v.kind === "number" && !v.unit && Number.isInteger(v.n) && v.n >= 1900 && v.n < 2100;
const weekend = (n: number) => [0, 6].includes(new Date(n).getUTCDay());
/** A length in the unit it was written in: 105 minutes written as hours are 1.75. */
const asWritten = (v: Value) => v.n / (SIZE[v.unit ?? (v.kind === "time" ? "hour" : "month")] ?? 1);
function addMonths(n: number, months: number): number { const d = new Date(n), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)).getUTCDate(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, Math.min(d.getUTCDate(), last)); }
function shift(from: number, by: Value, sign: number, timed = false): number | null {
  if (by.kind === "months") return Number.isInteger(by.n) ? addMonths(from, sign * by.n) + sign * (by.days ?? 0) * DAY + (((from % DAY) + DAY) % DAY) : null;
  if (by.kind === "time") return by.n % 1440 === 0 || timed ? from + sign * by.n * 60_000 : null;
  if (!Number.isInteger(by.n)) return null;
  let n = from; for (let left = by.n; left > 0; ) { n += sign * DAY; if (!weekend(n)) left--; }
  return n;
}
/** Two figures and what is done with them; null for a pair that makes no sense together ("$119 + 90 days"). */
function apply(op: string, a: Worked, b: Worked): Worked | null {
  const same = a.kind === b.kind;
  if ((a.days || b.days) && !((op === "+" || op === "-") && (a.kind === "date" || b.kind === "date"))) return null;
  if (op === "to" || op === "-") {
    // Two moments: how long it is between them. "to" runs from the first to the second; "-" is the later less the earlier.
    const [from, to] = op === "to" ? [a, b] : [b, a];
    if (same && a.kind === "clock") return { kind: "time", n: (((to.n - from.n) % 1440) + 1440) % 1440 }; // from the evening to the next morning
    if (same && a.kind === "weekday") return a.timed && b.timed ? { kind: "time", n: (((to.n - from.n) % WEEK) + WEEK) % WEEK } : a.timed || b.timed ? null : { kind: "time", n: (((to.n - from.n) % WEEK) + WEEK) % WEEK, unit: "day" };
    if (same && a.kind === "date") return { kind: "time", n: Math.abs(to.n - from.n) / 60_000, span: [Math.min(from.n, to.n), Math.max(from.n, to.n)] };
    if (same && a.kind === "month") return { kind: "months", n: Math.abs(to.n - from.n) };
    const year = (v: Value) => (isYear(v) ? v.n : v.kind === "date" ? new Date(v.n).getUTCFullYear() : null), [x, y] = [year(a), year(b)];
    if (x !== null && y !== null) return { kind: "months", n: 12 * Math.abs(x - y), unit: "year" };
    if (op === "to") return null;
  }
  if (op === "+" || op === "-") {
    const sign = op === "+" ? 1 : -1;
    if (a.kind === "date" && isLength(b)) { const n = shift(a.n, b, sign, a.timed); return n === null ? null : { kind: "date", n, ...(a.timed ? { timed: true as const } : {}) }; }
    if (op === "+" && isLength(a) && !isLength(b) && ["date", "month", "clock", "weekday"].includes(b.kind)) return apply(op, b, a);
    // Hours before or after a time of day, which may be another day: it is kept as minutes from the start of the first one.
    if (a.kind === "clock" && b.kind === "time") return { kind: "clock", n: a.n + sign * b.n };
    // A weekday stands for its place in the week, so a date in some week does the counting (4 January 1970 was a Sunday).
    if (a.kind === "weekday" && (b.kind === "time" || b.kind === "business")) { const week = 3 * DAY + 52 * 7 * DAY, n = shift(week + a.n * 60_000, b, sign, a.timed); return n === null ? null : { ...a, n: ((((n - week) / 60_000) % WEEK) + WEEK) % WEEK }; }
    if (a.kind === "month" && b.kind === "months" && Number.isInteger(b.n)) return { kind: "month", n: a.n + sign * b.n };
    // Which day of the month is not known, so the end is one of two months.
    if (a.kind === "month" && b.kind === "time" && b.n % 1440 === 0) { const y = Math.floor(a.n / 12), at = (day: number) => { const d = new Date(Date.UTC(y, day ? a.n % 12 : (a.n % 12) + 1, day) + sign * b.n * 60_000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }; return { kind: "month", n: at(1), to: at(0) }; }
    // A price for an hour is no amount yet.
    if (!same || !["money", "percent", "number", "time", "months", "business"].includes(a.kind) || Boolean(a.per && a.per.kind !== "thing") !== Boolean(b.per && b.per.kind !== "thing")) return null;
    return { kind: a.kind, n: a.n + sign * b.n, ...(a.per ? { per: a.per } : {}), ...(a.unit || b.unit ? { unit: isLength(a) && a.unit !== b.unit ? undefined : a.unit ?? b.unit } : {}) };
  }
  if (op === "round up") return same && b.n > 0 && ["number", "time", "months", "money"].includes(a.kind) ? { ...a, n: Math.ceil(a.n / b.n - 1e-9) * b.n } : null;
  if (op === "×") {
    if (b.kind === "percent" && a.kind !== "percent") [a, b] = [b, a];
    if (a.kind === "percent") {
      if (isLength(b) && a.per && a.per.kind === b.kind) return { kind: "percent", n: (a.n * b.n) / a.per.n };
      if (b.kind === "percent") return { kind: "percent", n: (a.n * b.n) / 100 };
      return b.kind === "money" || b.kind === "number" || isLength(b) ? { kind: b.kind, n: (a.n / 100) * b.n, part: true, ...(b.kind === "number" ? { ratio: true as const } : {}), ...(b.unit ? { unit: b.unit } : {}), ...(a.per ? { per: a.per } : b.per ? { per: b.per } : {}) } : null;
    }
    if (b.kind === "money") [a, b] = [b, a];
    if (a.kind === "money") {
      if (b.kind === "number") return { kind: "money", n: a.n * b.n };
      if (!isLength(b) || a.per?.kind === "thing") return null;
      return a.per ? (a.per.kind === b.kind ? { kind: "money", n: (a.n * b.n) / a.per.n } : null) : { kind: "money", n: a.n * asWritten(b) };
    }
    if (a.kind !== "number" && b.kind === "number") [a, b] = [b, a];
    // "4 hours per week × 52 weeks" are hours, and "2 loads per day × 7 days" loads.
    const timed = a.kind === "number" && a.per && a.unit ? unitOf(a.unit.split(" ").at(-1)!) : null;
    if (timed && a.per!.kind === b.kind) return { kind: timed === "month" || timed === "year" ? "months" : "time", n: ((a.n * b.n) / a.per!.n) * SIZE[timed]!, unit: timed };
    if (a.kind === "number" && a.per && a.per.kind !== "thing" && isLength(b)) return a.per.kind === b.kind ? { kind: "number", n: (a.n * b.n) / a.per.n, ...(a.unit ? { unit: a.unit } : {}) } : null;
    // "20 working days × 9 months", to be shared over 12 months in the next step.
    if (isLength(a) && isLength(b)) return { kind: a.kind, n: a.n * asWritten(b), part: true, ...(a.unit ? { unit: a.unit } : {}) };
    return a.kind === "number" && (isLength(b) || b.kind === "number") ? { kind: b.kind, n: a.n * b.n, part: true, ...(b.unit ?? a.unit ? { unit: b.unit ?? a.unit } : {}) } : null;
  }
  if (op !== "÷" || b.n === 0) return null;
  if (b.kind === "number") return ["money", "number", "time", "months", "business", "percent"].includes(a.kind) ? { ...a, n: a.n / b.n, ...(a.kind === "number" ? { ratio: true as const } : {}) } : null;
  if (b.kind === "percent") return a.kind === "money" || a.kind === "number" ? { ...a, n: a.n / (b.n / 100) } : same ? { kind: "number", n: a.n / b.n, ratio: true } : null;
  if (same && (isLength(a) || a.kind === "money")) return { kind: "number", n: a.n / b.n, ratio: true };
  if (isLength(a) && isLength(b)) return { kind: a.kind, n: a.n / asWritten(b), part: true, ...(a.unit ? { unit: a.unit } : {}) };
  return isLength(b) && a.kind === "money" ? { kind: "money", n: a.n / asWritten(b) } : isLength(b) && a.kind === "number" ? { kind: "number", n: a.n / asWritten(b) } : null;
}
/** A number that only changes a unit: 15 minutes ÷ 60 is 0.25 hours, a part × 100 is a percent. */
function changeUnit(op: string, a: Worked, by: number): Worked | null {
  if (a.kind === "number" && op === "×" && by === 100) return { kind: "percent", n: a.n * 100 };
  if (a.kind === "money" && a.per?.kind === "time" && op === "÷" && a.per.n === 60 && by === 60) return { ...a, n: a.n / 60, per: { kind: "time", n: 1 } };
  return isLength(a) && by !== 100 ? { kind: "number", n: op === "×" ? asWritten(a) * by : asWritten(a) / by, same: a } : null;
}

/** Half a unit of the last decimal written, as anybody rounds. A whole number stands for something near it only when it says "about", or when it is as good as exact. */
const rounded = (said: Value, n: number, size = 1) => { const off = Math.abs(said.n - n) / size; return off < 1e-6 || (off <= 0.5 * 10 ** -(said.decimals ?? 0) + 1e-9 && ((said.decimals ?? 0) > 0 || Boolean(said.about) || off <= 0.02 * Math.max(1, Math.abs(n) / size))); };
/** Months from one day to another, whole ones. */
function monthsBetween([from, to]: [number, number]): number { let m = 0; while (addMonths(from, m + 1) <= to) m++; return m; }
/** Does the result Claude gives agree with the sum? `"both"`: when both ends of a stretch of days are counted. */
function agrees(said: Value, v: Worked): boolean | "both" {
  if (v.same && agrees(said, v.same)) return true;
  if (v.span && said.kind === "business") {
    let n = 0; for (let d = v.span[0] + DAY; d <= v.span[1]; d += DAY) if (!weekend(d)) n++;
    return said.n === n || (said.n === n + 1 && !weekend(v.span[0]) ? "both" : false);
  }
  // "2 months and 3 days", counted on from the first day or back from the last.
  if (v.span && said.kind === "months" && said.days) { const [a, b] = v.span; return addMonths(a, said.n) + said.days * DAY === b || addMonths(b, -said.n) - said.days * DAY === a; }
  if (v.span && said.kind === "months") {
    const exact = monthsBetween(v.span), ends = monthsBetween([v.span[0], v.span[1] + DAY]), rest = (v.span[1] - addMonths(v.span[0], exact)) / DAY / 30.4;
    const fits = (n: number) => said.n === n || (said.unit === "year" && said.n === 12 * Math.floor(n / 12) && (said.n > 0));
    return fits(exact) || fits(ends) || (Boolean(said.about) && Math.abs(said.n - (exact + rest)) <= (said.unit === "year" ? 6 : 0.5));
  }
  if (v.kind === "date" && said.kind === "weekday") return Boolean(said.timed) === Boolean(v.timed) && new Date(v.n).getUTCDay() === Math.floor(said.n / 1440) && (!v.timed || (v.n % DAY) / 60_000 === said.n % 1440);
  if (v.kind === "month" && said.kind === "month" && v.to !== undefined) return said.n >= v.n && said.n <= v.to;
  if (said.kind === "percent" && v.kind === "number" && v.ratio) return Math.abs(said.n - v.n * 100) <= 0.5 * 10 ** -(said.decimals ?? 0) + 1e-9;
  if (said.kind === "number" && v.kind === "percent" && !said.unit) return agrees({ ...said, kind: "percent" }, v);
  // "2026 - 2008" gives 18, "20 working days × 9 months" gives 180: the unit was left off the result.
  if (said.kind === "number" && !said.unit && (isLength(v) || v.kind === "money")) return rounded(said, v.kind === "money" ? v.n : asWritten(v)) || (v.kind === "months" && said.n * 12 === v.n);
  if (said.kind === "time" && v.kind === "business" && v.part) return said.n === v.n * 1440; // a part of 20 working days, said as "15 days"
  if (said.kind !== v.kind || (said.days ?? 0) !== (v.days ?? 0)) return false;
  switch (v.kind) {
    case "money": return Math.abs(said.n - v.n) < 0.51 * 10 ** -Math.max(2, said.decimals ?? 0);
    case "percent": return Math.abs(said.n - v.n) <= 0.5 * 10 ** -(said.decimals ?? 0) + 1e-9;
    case "number": return rounded(said, v.n);
    case "time": case "months": case "business": if (rounded(said, v.n, SIZE[said.unit ?? ""] ?? 1)) return true; return v.span !== undefined && said.kind === "time" && said.n === v.n + 1440 ? "both" : false;
    case "date": if (said.yearless) { const [a, b] = [new Date(said.n), new Date(v.n)]; return a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate() && Boolean(said.timed) === Boolean(v.timed) && (!v.timed || said.n % DAY === v.n % DAY); } return said.n === v.n && Boolean(said.timed) === Boolean(v.timed);
    default: return said.n === v.n && Boolean(said.timed) === Boolean(v.timed);
  }
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.006;
/** The same day in another year. */
const years = (v: Value, by: number): Value => (by === 0 ? v : { ...v, n: addMonths(v.n, 12 * by) + (((v.n % DAY) + DAY) % DAY) });
const loose = (v: Value) => v.kind === "date" && v.yearless === true;
const equal = (a: Value, b: Value): boolean => (a.days ?? 0) === (b.days ?? 0) && (((loose(a) || loose(b)) && a.kind === b.kind && [-1, 1].some((y) => equal({ ...years(a, y), yearless: undefined }, { ...b, yearless: undefined }))) || (a.kind === b.kind && near(a.n, b.n)) || (a.kind === "number" && !a.unit && (near(a.n, b.n) || (isLength(b) && near(a.n, asWritten(b))))) || (b.kind === "number" && a.kind === "percent" && near(a.n, b.n * 100)) || (a.kind === "date" && b.kind === "date" && Math.floor(a.n / DAY) === Math.floor(b.n / DAY) && !(a.timed && b.timed)));
const joined = (t: string) => flat(t).replace(/(?<=\p{L})- (?=\p{L})/gu, "-");
/** A plain number read as what it stands for: "45" from "waited 45 min" is 45 minutes. */
const as = (v: Value, like: Value): Value => ({ kind: like.kind, n: v.n * (isLength(like) && like.kind !== "business" ? SIZE[like.unit ?? (like.kind === "time" ? "hour" : "month")]! : 1), ...(like.unit ? { unit: like.unit } : {}) });

/** "9 January" may be last year's, this year's or the next one: a result that names its year, or its weekday, says which. A weekday is only believed for the one near today. */
export function checkSum(s: Step, from: SumFrom): Checked {
  const first = once(s, from, 0);
  if (first.ok || first.what === "unread") return first;
  for (const by of [1, -1]) { const other = first.what === "wrong" ? once(s, from, by) : first; if (other.ok) return other; }
  const rate = once(s, from, 0, true); // "11.5 litres × 365", for a year
  return rate.ok || (rate.what === "wrong" && first.what === "strange") ? rate : first;
}
function once(s: Step, from: SumFrom, by: number, rate = false): Checked {
  const said = flat(s.gives).split(/,? or | = |,? \(|\)$/).filter(Boolean).map((g) => readFigure(g, from.today)), kind = said[0]?.kind; // "60 minutes, or 1 hour": each must be right
  const no = (what: "unread" | "strange" | "wrong", why: string): Checked => ({ ok: false, what, why });
  const op = ({ "*": "×", x: "×", of: "×", "/": "÷", "−": "-", "–": "-", until: "to" } as Record<string, string>)[s.do.trim().toLowerCase()] ?? s.do.trim().toLowerCase(), FORM = 'write it as one plain figure, such as "$119", "$95 per hour", "50%", "1 hour 45 minutes", "3 business days", "10 March 2026", "Saturday 10 am" or "6 loads"';
  if (!(STEPS as readonly string[]).includes(op)) return no("unread", `"do" is "${s.do}": use one of ${STEPS.map((x) => `"${x}"`).join(", ")}, one step for each`);
  if (s.figures.length < 2) return no("unread", 'a step in "worked_out" needs two figures or more');
  const read = s.figures.map((f) => readFigure(f.is, from.today)), blank = read.findIndex((v) => v === null);
  if (blank >= 0) return no("unread", `the figure "${s.figures[blank]!.is}" cannot be read: ${FORM}`);
  if (said.length === 0 || said.some((v) => v === null)) return no("unread", `the result "${s.gives}" cannot be read: ${FORM}`);

  const open = (read as Value[]).some(loose), values = (read as Value[]).map((v) => (loose(v) ? years(v, by) : v)), quotes = joined(from.quotes.join(" ; ")), question = joined(from.question), all = `${quotes} ; ${question}`, shown = new Set(figuresShown([...from.quotes, from.question])), english = isEnglish(question);
  const now = from.today, today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  /** Are the words there? A slip that Claude put right in copying ("February" for "Febuary") does not matter while the numbers stand there in that order: then the text itself is read, not the copy. */
  const where = (words: string): { at: "quotes" | "question"; text: string } | null => {
    const w = joined(words).replace(/^["']|["'.]$/g, ""); if (!w) return null;
    const numbers = w.match(/\d+(?:\.\d+)?/g), inOrder = numbers && new RegExp(`(?:[^\\s\\d]+ ){0,2}(?<![\\d.])${numbers.map((n) => n.replace(".", "\\.")).join("[^\\d]{1,25}")}(?!\\d)(?:[^\\s\\d]* ?[^\\s\\d]+){0,3}`);
    const places = [["quotes", quotes], ["question", question]] as const;
    // "90" copied from "90 minutes": the unit beside it belongs to it.
    for (const [at, t] of places) { const i = t.indexOf(w); if (i >= 0) return { at, text: w + (/\d$/.test(w) ? /^ ?-?(?:%|\$|(?:minute|min|hour|hr|day|week|month|year)s?\b)/.exec(t.slice(i + w.length))?.[0] ?? "" : "") }; }
    for (const [at, t] of [places[1], places[0]]) { const m = inOrder?.exec(t); if (m) return { at, text: m[0] }; }
    return null;
  };
  const fits = (words: string, v: Value) => { const there = where(words); return there !== null && wordsFit(there.text, v, { all, question, today: now, english: there.at === "quotes" || english }); };
  /** The figure as it stands there, when the words that were copied are not there or hold no number; words that say another number are believed. */
  const printed = (v: Value, words: string): boolean => {
    if (/\d/.test(where(words)?.text ?? "")) return false;
    if (v.kind === "business") return new RegExp(`(?<![\\d.])${v.n} (?:business|working) days?\\b`).test(all);
    if (["money", "percent", "number", "time", "months", "clock"].includes(v.kind)) return figuresShown([inWords({ kind: v.kind, n: v.n })]).every((k) => shown.has(k));
    return false;
  };
  // "Came at 9, left at 11.15" is no 2.15 of anything.
  if ((op === "-" || op === "to") && values.every((v) => v.kind === "number" && !v.unit) && said.every((g) => g!.kind === "number" && !g!.unit) && s.figures.some((f) => /^\d{1,2}\.[0-5]\d$/.test(f.is.trim()))) return no("unread", `"${s.figures.map((f) => f.is).join(`" and "`)}" look like times of day: write them as "9 am" and "11:15 am"`);
  const isToday = (v: Value) => (v.kind === "date" && !v.timed && Math.abs(v.n - today) === 0) || (v.kind === "number" && v.n === now.getUTCFullYear()) || (v.kind === "month" && v.n === now.getUTCFullYear() * 12 + now.getUTCMonth());
  // To the cent is how an amount is written, not a step of its own.
  if (op === "round up" && values.length === 2 && values.every((v) => v.kind === "money") && values[1]!.n === 0.01 && from.before.some((b) => equal(values[0]!, b)) && Math.abs(Math.ceil(values[0]!.n * 100 - 1e-6) / 100 - said[0]!.n) < 1e-6) return { ok: true, shown: "", used: [], result: said[0]!, ways: values.slice(0, 1).concat(said[0]!).flatMap(waysToSay), days: [] };
  // "It is 5 now", beside a moment with a day: an hour without its day is today's. When it is not, the result does not come out.
  if ((op === "to" || op === "-") && values.some((v) => v.kind === "date" && v.timed)) values.forEach((v, i) => { if (v.kind === "clock" && fits(s.figures[i]!.from, v)) values[i] = { kind: "date", n: today + v.n * 60_000, timed: true }; });
  // "3 November to 5 January": no year was written, so the second is the one after the first.
  if (op === "to" && values.length === 2 && values.every((v) => v.kind === "date" && v.yearless) && values[1]!.n < values[0]!.n) values[1] = years(values[1]!, 1);
  const unit: boolean[] = values.map(() => false), /** Days in a week, months in a year. */ made = [...unit];
  let limit = false;
  const own: string[] = []; // the visitor's words that were read without being sure
  for (const [i, v] of values.entries()) {
    if (rate && (op === "×" || op === "÷") && !from.before.some((b) => equal(v, b))) { const prices = values.filter((x) => x.kind === "money"), u = prices.some((x) => x.per && x.per.kind !== "thing") ? null : unitsIn(v, from.question, prices.length > 0); if (u) { values[i] = u; made[i] = true; continue; } }
    const step = from.before.find((b) => b.kind === v.kind && b.exact !== undefined && equal(v, b)); if (step) values[i] = { ...v, n: step.exact! };
    // "An hour" is sixty minutes, and never sixty times a price.
    if (op === "×" && v.kind === "number" && !v.unit && (v.n === 24 || v.n === 60) && !/\d|sixty|twenty/.test(flat(s.figures[i]!.from)) && values.some((x) => x.kind === "money" && !x.per) && !from.before.some((b) => equal(v, b))) return no("strange", `"${s.figures[i]!.is}" is nobody's figure: the price is not for a part of that time`);
    const words = s.figures[i]!.from, relative = /^(today|tomorrow|yesterday)$/.exec(flat(s.figures[i]!.is));
    if (from.before.some((b) => equal(v, b)) || isToday(v) || relative || printed(v, words) || fits(words, v) || (v.kind === "number" && v.n === 1) || (v.kind === "percent" && v.n === 100)) continue;
    if (((v.kind === "time" && v.n === 1440) || (v.kind === "business" && v.n === 1)) && (op === "+" || op === "-") && values.some((x) => x.kind === "date" || x.kind === "weekday")) continue; // the day after
    { const there = where(words); if (there && isEdge(there.text, v, { all, question, today: now, english: there.at === "quotes" || english })) { limit = true; continue; } }
    // "Last Monday" is three days before today.
    if (v.kind === "time" && v.n % 1440 === 0 && (op === "+" || op === "-") && values.some(isToday) && fits(words, { kind: "date", n: today + (op === "+" ? 1 : -1) * v.n * 60_000 })) continue;
    if (v.kind === "number" && UNITS.has(v.n) && (op === "×" || op === "÷")) { unit[i] = true; continue; }
    // The person's own words say no other figure, and Claude read one in them that this code cannot ("christmas eve 2025"): it is worked with, and they are shown how it was read, so they can put it right.
    const copied = joined(words).replace(/^["']|["'.]$/g, "");
    if (copied && copied.length <= 60 && question.includes(copied) && mayMean(copied, v, { all, question, today: now, english, pages: flat(from.pages ?? "") })) { own.push(`“${words.trim().replace(/^["“']|["”'.]$/g, "")}” as ${inWords(v)}`); continue; }
    if (/^(?:the )?(?:result of )?(?:step|sum) ?\d+/.test(flat(words))) return no("strange", `"${s.figures[i]!.is}" is not what the step before gave`);
    return no("strange", where(words) ? `"${s.figures[i]!.is}" does not follow from the words "${words}": copy the words that give it, or correct the figure` : `the words "${words}", given for "${s.figures[i]!.is}", are in none of its quotes and not in the question: copy them as they stand there, or quote the line that gives the figure`);
  }
  // "45 minutes - 15": the unit was left off one of them.
  if (op === "+" || op === "-" || op === "to" || op === "round up") { const like = values.find((v) => isLength(v) || v.kind === "money"); if (like) values.forEach((v, i) => { if (v.kind === "number" && !v.unit && !isYear(v)) { const typed = as(v, like); if (from.before.some((b) => equal(typed, b)) || fits(s.figures[i]!.from, typed) || printed(typed, s.figures[i]!.from)) values[i] = typed; } }); }
  // "1.75 × $95 per hour", with 1.75 from "1h45": a number that stands for a length is one.
  if (op === "×" && values.some((v) => v.per && v.per.kind !== "thing")) values.forEach((v, i) => { if (v.kind === "number" && !v.unit && !v.per && !unit[i]) for (const [kind, u] of [["time", "hour"], ["time", "minute"], ["time", "day"], ["months", "month"], ["months", "year"]] as const) { const typed = as(v, { kind, n: 0, unit: u }); if (from.before.some((b) => isLength(b) && equal(typed, b)) || fits(s.figures[i]!.from, typed)) { values[i] = typed; break; } } });
  let v: Worked | null = values[0]!;
  if (unit[0] && values.length === 2 && op === "×") { values.reverse(); unit.reverse(); v = values[0]!; }
  for (let i = 1; v && i < values.length; i++) v = unit[i] ? changeUnit(op, v, values[i]!.n) : apply(op, v, values[i]!);
  if (unit[0] || !v) { const lone = unit.findIndex(Boolean); return lone >= 0 ? no("strange", `"${s.figures[lone]!.is}" is in none of its quotes and not in the question, and it changes no unit here`) : no("unread", `${values.map(inWords).join(` ${op} `)} makes no sense: those figures cannot be put together that way`); }
  // "40 × 22" gives 880, and the reply says $880: the sign or the unit was left off its figures.
  const bare = v.kind === "number" && !v.ratio && values.every((x) => (x.kind === "number" && !x.unit) || isLength(x)) && values.some((x) => x.kind === "number" && !x.unit);
  const typed = (g: Value) => bare && (g.kind === "money" || isLength(g)) && (isLength(g) ? rounded({ ...g, n: asWritten(g) }, v!.n) || rounded({ ...g, n: g.n }, v!.n) : Math.abs(g.n - v!.n) < 0.0051) && values.some((x, i) => { const y = as(x, g); return fits(s.figures[i]!.from, y) || printed(y, s.figures[i]!.from) || from.before.some((b) => b.kind === g.kind && equal(y, b)); });
  // "11.5 litres × 7 days" is 80.5 litres, for one run a day: the unit of the result is that of the thing counted.
  const counted = op === "×" && isLength(v) ? values.find((x) => x.kind === "number" && x.unit) : undefined, total = counted && values.reduce((p, x) => p * (isLength(x) ? asWritten(x) : x.n), 1);
  if (counted && (said as Value[]).every((g) => g.kind === "number" && g.unit && counted.unit!.startsWith(g.unit.split(" ")[0]!))) v = { kind: "number", n: total!, unit: counted.unit };
  const verdicts = (said as Value[]).map((g) => typed(g) || agrees(g, v!));
  if (verdicts.some((x) => x === false)) return no("wrong", `${line(op, values)} gives ${inWords(v.span && kind === "months" ? { kind: "months", n: monthsBetween(v.span) } : v.ratio && kind === "percent" ? { kind: "percent", n: v.n * 100 } : v)}, not "${s.gives}"`);

  /** Which of its years is meant, when that one is within two months of today; no year of its own is made up otherwise. */
  const close = (x: Value) => [0, 1, -1].map((y) => years(x, y)).find((y) => Math.abs(y.n - today) <= 61 * DAY);
  if (open && said.some((g) => g!.kind === "weekday") && values.some((x) => loose(x) && close(x)?.n !== x.n)) return no("wrong", `${line(op, values)}: the weekday is not that of the day meant; write the date with its year`);
  const settled = open && said.some((g) => g!.kind === "weekday" || g!.kind === "month" || (g!.kind === "date" && !g!.yearless));
  if (settled) values.forEach((x, i) => { if (loose(x)) values[i] = { ...x, yearless: undefined }; });
  const g = said[0]!, exact = typed(g) || g.kind !== v.kind || Math.abs(g.n - v.n) < 1e-6 || v.kind === "money" || g.yearless === true;
  const result: Value = g.yearless ? { ...g, n: v.n, yearless: open || undefined } : g.kind === "number" && !g.unit && !typed(g) && (isLength(v) || v.kind === "money") ? { ...v } : g.kind === "number" && !g.unit && v.unit ? { ...g, unit: v.unit } : { ...g, ...(g.kind === "money" || g.kind === "percent" ? { per: undefined } : {}) };
  const about = g.about || (v.to !== undefined && v.to !== v.n) || (!exact && verdicts[0] !== "both") || (g.kind === "percent" && v.ratio && Math.abs(g.n - v.n * 100) > 1e-6);
  if (g.kind === v.kind && (g.kind === "number" || g.kind === "percent") && Math.abs(g.n - v.n) > 1e-9) result.exact = v.n;
  return { ok: true, shown: `${line(op, values)} = ${about ? "about " : ""}${inWords(result)}${verdicts[0] === "both" ? ", both days counted" : ""}${own.length > 0 ? `, taking ${own.join(" and ")}` : ""}`, used: values.filter((_, i) => !unit[i] && !made[i]), ...(limit ? { limit } : {}), result, ways: [...values, result, ...(v.kind === "money" ? [v] : [])].flatMap(waysToSay), days: [...values, result].flatMap((x) => { const y = loose(x) ? close(x) : x; return (y && weekdayOf(y)) ?? []; }) };
}
/** The step as the visitor reads it, made from its figures and never from Claude's own words. */
function line(op: string, values: Value[]): string {
  if (op === "round up") return `${inWords(values[0]!)}, rounded up to steps of ${values.slice(1).map(inWords).join(", ")}`;
  if (op === "×" && values.length === 2 && values.some((v) => v.kind === "percent" && !v.per) && values.some((v) => v.kind !== "percent")) { const [p, x] = values[0]!.kind === "percent" ? values : [values[1]!, values[0]!]; return `${inWords(p!)} of ${inWords(x!)}`; }
  return values.map(inWords).join(` ${({ "-": "−" } as Record<string, string>)[op] ?? op} `);
}
