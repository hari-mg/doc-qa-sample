// Figures and the words they come from (31 Dec, the second list). Claude gives a figure in a plain English form ("1 hour 45 minutes", "12 February 2026") and copies the words it read it from, as the
// person or the page wrote them ("1h45", "12th of Febuary"). This file reads the plain form, and says whether those words can mean it. How somebody spells a date then no longer matters: a figure is
// refused only when its words are nowhere, hold no such number, or say something else.
import { LANGUAGES } from "./danger.ts";

/** Lengths of time are kept in minutes, or in months where a month has no fixed number of days; `business` counts Monday to Friday. A weekday counts in minutes from Sunday. */
export type Kind = "money" | "percent" | "number" | "time" | "months" | "business" | "date" | "month" | "clock" | "weekday" | "beside";
export type Value = { kind: Kind; n: number; /** Days beyond whole months: "2 months and 3 days". */ days?: number; /** The last month it can be: "March 2025 + 90 days" ends in May or June. */ to?: number; /** A date or a weekday with its time of day. */ timed?: true; /** "2 December": the year was not written, so it is worked with as this year's, and never shown with one. */ yearless?: true;
  /** A price or a share for each of something: minutes or months for a length ("$25 per 15 minutes"), 0 for anything else ("per mile"). */ per?: { kind: "time" | "months" | "thing"; n: number };
  /** What a plain number counts ("litres"), or the unit a length was written in. */ unit?: string; /** Decimals written, and "about": how exactly the result was said. */ decimals?: number; about?: true; /** The result of a step before it was rounded: the next step goes on with this. */ exact?: number };

const DAY = 86_400_000, WEEK = 10_080;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** Words that hold a number without looking like one. */
const COUNTS: Record<string, number> = { a: 1, an: 1, each: 1, single: 1, once: 1, first: 1, both: 2, couple: 2, pair: 2, twice: 2, double: 2, second: 2, another: 2, third: 3, thrice: 3, triple: 3, dozen: 12 };
const SHARES: Record<string, number> = { half: 0.5, halves: 0.5, quarter: 0.25, third: 1 / 3, fifth: 0.2, double: 2 };
const PERIOD = "(?:minute|hour|day|week|month|year)", ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
/** Words put into the forms the rest of this file reads: "three-quarters", "a couple of hours", "a hundred", "3/4 hour", "the third of", a feast day. */
const plainer = (t: string): string => t.replace(/(\p{L})-(?=\p{L})/gu, "$1 ")
  .replace(/\bnew year'?s eve\b/g, "31 december").replace(/\bnew year'?s day\b/g, "1 january").replace(/\b(?:christmas|xmas)(?: day)?\b(?! eve)/g, "25 december")
  .replace(new RegExp(`\\b(?:(twenty|thirty) )?(${ORDINALS.join("|")}) of (?=\\p{L})`, "gu"), (m, tens: string | undefined, o: string) => { const n = (tens ? WORDS[tens]! : 0) + ORDINALS.indexOf(o) + 1; return n <= 31 ? `${n} of ` : m; })
  .replace(/\b(?:a )?couple(?: of)? (?=\p{L})/gu, "2 ").replace(/\ban? (?=(?:hundred|thousand|grand)\b)/g, "one ").replace(/\b(?:an?|one|the (?:past|last)) decade\b/g, "10 years")
  .replace(new RegExp(`(?<![\\d/.]|\\d (?:and )?)(\\d{1,2})/(\\d{1,2})(?: of)?(?: an?)? (?=${PERIOD}s?\\b)`, "g"), (m, a: string, b: string) => (Number(a) < Number(b) ? `${Number(a) / Number(b)} ` : m))
  .replace(/(\d+) dollars? and (\d\d?) cents?\b/g, (_, a: string, b: string) => `$${a}.${b.padStart(2, "0")}`)
  // One word between the number, or "a", and its unit says how, not how much: "a full hour", "2 solid hours".
  .replace(new RegExp(`\\b(an?|the|one|this|that|past|last|\\d+(?:\\.\\d+)?) (?!half|quarter|business|working|work|and|or|to|of|first|last|next|previous|second|third|other)\\p{L}{3,} (?=${PERIOD}s?\\b)`, "gu"), "$1 ")
  .replace(new RegExp(`^(${PERIOD})$`), "1 $1");

export const flat = (t: string): string => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, "-").replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/(\d),(?=\d{1,2}(?![\d,]))/g, "$1.")
  .replace(/(\d)? ?([½¼¾])/g, (_, d: string | undefined, f: string) => `${d ?? "0"}${{ "½": ".5", "¼": ".25", "¾": ".75" }[f]}`).replace(/\s+/g, " ").trim();
/** One or two slips of the fingers: a letter more, less, other, or two changed round. */
function near(a: string, b: string): boolean {
  const most = b.length >= 7 ? 2 : b.length >= 5 ? 1 : 0;
  if (Math.abs(a.length - b.length) > most || a[0] !== b[0]) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]! <= most;
}
const unaccented = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
/** The names of the months and the weekdays in English and in the app's other languages, long and short, as the runtime knows them. */
let calendar: { months: Map<string, Set<number>>; days: Map<string, Set<number>> } | null = null;
function names() {
  if (calendar) return calendar;
  const months = new Map<string, Set<number>>(), days = new Map<string, Set<number>>();
  const add = (to: typeof months, name: string, i: number) => { const n = unaccented(name.toLowerCase()).replace(/\.$/, ""); if (n.length > 1 && !/\d/.test(n)) to.set(n, (to.get(n) ?? new Set()).add(i)); };
  for (const lang of ["en", ...LANGUAGES]) for (const width of ["long", "short"] as const) {
    const month = [new Intl.DateTimeFormat(lang, { month: width, timeZone: "UTC" }), new Intl.DateTimeFormat(lang, { day: "numeric", month: width, timeZone: "UTC" })], day = new Intl.DateTimeFormat(lang, { weekday: width, timeZone: "UTC" });
    for (let i = 0; i < 12; i++) for (const f of month) add(months, f.formatToParts(Date.UTC(2026, i, 15)).find((p) => p.type === "month")!.value, i);
    for (let i = 0; i < 7; i++) add(days, day.format(Date.UTC(1970, 0, 4 + i)), i);
  }
  add(months, "sept", 8); for (const [n, i] of [["tues", 2], ["weds", 3], ["thur", 4], ["thurs", 4]] as const) add(days, n, i);
  return (calendar = { months, days });
}
/** Which months, or weekdays, these words name; a slip in an English name is read through. Empty when they name none. */
function named(words: string, which: "months" | "days"): Set<number> {
  const t = unaccented(words), out = new Set<number>(), list = names()[which], single = t.match(/\p{L}+/gu) ?? [];
  for (const w of single) { const base = list.get(w) ?? (which === "days" ? list.get(w.replace(/s$/, "")) : undefined); base?.forEach((i) => out.add(i)); }
  for (const [n, set] of list) if (/[^\x00-\x7f]/.test(n) ? t.includes(n) : /[^a-z]/.test(n) && t.includes(n)) set.forEach((i) => out.add(i));
  if (out.size === 0) for (const w of single) (which === "months" ? MONTHS : WEEKDAYS).forEach((n, i) => { if (near(w, n)) out.add(i); });
  return out;
}

// ---- The plain form ----
const LENGTHS: Record<string, [Kind, number]> = { minute: ["time", 1], hour: ["time", 60], day: ["time", 1440], week: ["time", WEEK], month: ["months", 1], year: ["months", 12] };
const SHORT: Record<string, string> = { m: "minute", min: "minute", h: "hour", hr: "hour", d: "day", w: "week", wk: "week", mo: "month", mth: "month", y: "year", yr: "year" };
/** The unit of time a word stands for, in English, slips read through. */
export function unitOf(word: string): string | null {
  const w = word.replace(/\.$/, ""), one = w.length > 1 ? w.replace(/s$/, "") : w;
  if (LENGTHS[one]) return one;
  if (SHORT[one]) return SHORT[one]!;
  return w.length < 4 ? null : (Object.keys(LENGTHS).find((u) => near(one, u) || (one.length >= 4 && [...one].sort().join("") === [...u].sort().join(""))) ?? null);
}
const NUM = "\\d+(?:\\.\\d+)?", UNIT = "(?:minute|min|hour|hr|day|week|month|year)s?";
const monthOf = (t: string) => MONTHS.findIndex((m) => m.startsWith(t.slice(0, 3)));
const MONTH = `(?:${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")}|sept)`, WEEKDAY = `(?:${WEEKDAYS.map((d) => `${d}|${d.slice(0, 3)}`).join("|")})`;
const CLOCK = "(?:(\\d{1,2})(?:[:.](\\d\\d))? ?([ap])\\.?m\\.?|(\\d{1,2}):(\\d\\d)|(noon|midday|midnight))";
const clockOf = (m: (string | undefined)[]): number | null => { const n = m[5] ? (m[5] === "midnight" ? 0 : 720) : m[0] !== undefined ? ((Number(m[0]) % 12) + (m[2] === "p" ? 12 : 0)) * 60 + Number(m[1] ?? 0) : Number(m[3]) * 60 + Number(m[4]); return n < 1440 ? n : null; };
const dateOf = (y: number, m: number, d: number): number | null => { const n = Date.UTC(y, m, d), at = new Date(n); return at.getUTCMonth() === m && at.getUTCDate() === d ? n : null; };
const decimalsOf = (n: string) => n.split(".")[1]?.length ?? 0;

function lengthIn(t: string): Value | null {
  if (!new RegExp(`^${NUM} ?${UNIT}(?:(?:,| and|, and)? ${NUM} ?${UNIT})*$`).test(t)) return null;
  const parts = [...t.matchAll(new RegExp(`(${NUM}) ?(${UNIT})`, "g"))].map((m) => ({ n: m[1]!, unit: unitOf(m[2]!)! })), kind = LENGTHS[parts[0]!.unit]![0];
  const rest = parts.filter((p) => LENGTHS[p.unit]![0] !== kind);
  // "2 months and 3 days": a month has no fixed number of days, so both are kept.
  if (rest.length > 0) return kind === "months" && rest.length === 1 && parts.at(-1) === rest[0] && rest[0]!.unit === "day" && parts.every((p) => decimalsOf(p.n) === 0) ? { kind, n: parts.slice(0, -1).reduce((s, p) => s + Number(p.n) * LENGTHS[p.unit]![1], 0), days: Number(rest[0]!.n) } : null;
  return { kind, n: parts.reduce((s, p) => s + Number(p.n) * LENGTHS[p.unit]![1], 0), ...(parts.length === 1 ? { unit: parts[0]!.unit, decimals: decimalsOf(parts[0]!.n) } : {}) };
}
/** A label is shown to the visitor, so it is a word or two and nothing else. */
const LABEL = "[\\p{L}°][\\p{L}'°²³-]*(?: [\\p{L}][\\p{L}'°²³-]*){0,2}";
/** One figure in its plain form, or null: "I cannot read this" is not "this is wrong". */
export function readFigure(text: string, today: Date): Value | null {
  let t = flat(text).replace(/[.;]$/, "").replace(/\b12(?::00)? ?(noon|midday|midnight)\b/g, "$1");
  const about = /^(?:about|around|approximately|approx\.?|roughly|nearly|almost|circa|~|≈) ?/.exec(t);
  if (about) t = t.slice(about[0].length);
  const v = plainFigure(t, today);
  return v && about ? { ...v, about: true } : v;
}
function plainFigure(t: string, today: Date): Value | null {
  let m: RegExpExecArray | null;
  const year = today.getUTCFullYear(), midnight = Date.UTC(year, today.getUTCMonth(), today.getUTCDate());
  // A time of day and its day, in either order: "Saturday 10 am", "10 am on 3 March 2026", "8 am the day before".
  if ((m = new RegExp(`^(?:at )?${CLOCK}(?:,? (?:on )?(.+))?$`).exec(t))) {
    const at = clockOf(m.slice(1, 7)), day = m[7] ? plainDay(m[7], year, midnight) : undefined;
    return at === null || day === null ? null : day ? withTime(day, at) : { kind: "clock", n: at };
  }
  if ((m = new RegExp(`^(.+?),? (?:at )?${CLOCK}$`).exec(t))) { const at = clockOf(m.slice(2, 8)), day = plainDay(m[1]!, year, midnight); if (day && at !== null) return withTime(day, at); }
  const day = plainDay(t, year, midnight);
  if (day) return day.kind === "beside" ? null : day;
  if ((m = new RegExp(`^(${MONTH})\\.?,? (?:of )?(\\d{4})$`).exec(t))) return { kind: "month", n: Number(m[2]) * 12 + monthOf(m[1]!) };
  if ((m = /^(\d{4})-(\d\d)$/.exec(t)) && Number(m[2]) >= 1 && Number(m[2]) <= 12) return { kind: "month", n: Number(m[1]) * 12 + Number(m[2]) - 1 };
  const per = (words: string | undefined): Pick<Value, "per"> => { if (!words) return {}; const l = lengthIn(/^\d/.test(words) ? words : `1 ${words}`); return { per: l ? { kind: l.kind as "time" | "months", n: l.n } : { kind: "thing", n: 0 } }; };
  const EACH = "(?: ?(?:per|an?|each|for each|for every|every|\\/) ?(.+))?";
  if ((m = new RegExp(`^(?:us)?\\$ ?(${NUM})${EACH}$`).exec(t) ?? new RegExp(`^(${NUM}) ?(?:us )?(?:dollars?|usd)${EACH}$`).exec(t))) return { kind: "money", n: Number(m[1]), decimals: decimalsOf(m[1]!), ...per(m[2]) };
  if ((m = new RegExp(`^(${NUM}) ?(?:%|percent|per cent)${EACH}$`).exec(t))) return { kind: "percent", n: Number(m[1]), decimals: decimalsOf(m[1]!), ...per(m[2]) };
  if ((m = new RegExp(`^(${NUM})[ -]?(?:(?:business|working)[ -]days?|weekdays?)$`).exec(t))) return { kind: "business", n: Number(m[1]), unit: "business day", decimals: decimalsOf(m[1]!) };
  const length = lengthIn(t.replace(/(\d)-(?=\p{L})/gu, "$1 ").replace(/\b(?:calendar|consecutive|full|whole|more|extra) (?=\p{L})/gu, ""));
  if (length) return length;
  if ((m = new RegExp(`^(${NUM}) ?(?:per|an?|each|every|\\/) ?(.+)$`).exec(t))) { const each = per(m[2]); if (each.per?.kind !== "thing") return { kind: "number", n: Number(m[1]), decimals: decimalsOf(m[1]!), ...each }; } // "18.50 per hour": the sign was left off
  if ((m = new RegExp(`^(${NUM}) ([\\p{L}°]+(?: (?!per\\b|an?\\b|each\\b|every\\b)\\p{L}+)?) (?:per|an?|each|every) (.+)$`, "u").exec(t))) { const each = per(m[3]); if (each.per?.kind !== "thing") return { kind: "number", n: Number(m[1]), unit: m[2]!, decimals: decimalsOf(m[1]!), ...each }; } // "2 loads per day"
  if ((m = new RegExp(`^(${NUM})(?: ?(${LABEL}))?$`, "u").exec(t))) return { kind: "number", n: Number(m[1]), decimals: decimalsOf(m[1]!), ...(m[2] ? { unit: m[2] } : {}) };
  return null;
}
function plainDay(t: string, year: number, midnight: number): Value | null {
  let m: RegExpExecArray | null;
  const made = (n: number | null, yearless = false): Value | null => (n === null ? null : { kind: "date", n, ...(yearless ? { yearless: true as const } : {}) });
  if (/^(today|tomorrow|yesterday)$/.test(t)) return made(midnight + (t === "tomorrow" ? DAY : t === "yesterday" ? -DAY : 0));
  if (/^(?:the )?(?:day before|previous day|day earlier)$/.test(t)) return { kind: "beside", n: -1440 };
  if (/^(?:the )?(?:day after|next day|following day|day later)$/.test(t)) return { kind: "beside", n: 1440 };
  if (/^(?:the )?same day$/.test(t)) return { kind: "beside", n: 0 };
  const s = t.replace(new RegExp(`^${WEEKDAY},? (?=\\S)`), ""); // "Friday 1 January 2027"
  if ((m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s))) return made(dateOf(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if ((m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\.?(?:,? (\\d{4}))?$`).exec(s))) return made(dateOf(Number(m[3] ?? year), monthOf(m[2]!), Number(m[1])), !m[3]);
  if ((m = new RegExp(`^(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?$`).exec(s))) return made(dateOf(Number(m[3] ?? year), monthOf(m[1]!), Number(m[2])), !m[3]);
  if ((m = new RegExp(`^(${WEEKDAY})s?$`).exec(t))) return { kind: "weekday", n: WEEKDAYS.findIndex((d) => d.startsWith(m![1]!.slice(0, 3))) * 1440 };
  return null;
}
const withTime = (day: Value, at: number): Value => (day.kind === "beside" ? { kind: "clock", n: at + day.n } : { ...day, n: day.n + at * (day.kind === "date" ? 60_000 : 1), timed: true });

// ---- What the visitor reads ----
const round = (n: number, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
const money = (n: number) => `$${round(n).toFixed(2).replace(/\.00$/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const count = (n: number, unit: string) => { const x = round(n); return `${x} ${unit}${x === 1 ? "" : "s"}`; };
const ofDay = (n: number) => `${Math.floor(n / 60) % 12 || 12}${n % 60 ? `:${String(n % 60).padStart(2, "0")}` : ""} ${n < 720 ? "am" : "pm"}`;
const upper = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
/** 105 minutes as "1 hour 45 minutes", 21 months as "1 year 9 months". */
function long(n: number, sizes: [string, number][]): string { const out: string[] = []; let left = round(n, 4); for (const [i, [unit, size]] of sizes.entries()) { const x = i === sizes.length - 1 ? round(left / size) : Math.floor(left / size + 1e-9); if (x > 0) out.push(count(x, unit)); left -= x * size; } return out.join(" ") || count(0, sizes.at(-1)![0]); }
export function inWords(v: Value): string {
  const per = v.per ? ` per ${v.per.kind === "thing" ? "unit" : inWords({ kind: v.per.kind, n: v.per.n }).replace(/^1 /, "")}` : "";
  switch (v.kind) {
    case "money": return `${money(v.n)}${v.per?.kind === "thing" ? "" : per}`;
    case "percent": return `${round(v.n, Math.max(2, v.decimals ?? 0))}%${v.per?.kind === "thing" ? "" : per}`;
    case "business": return count(v.n, "business day");
    case "months": return v.days ? `${inWords({ ...v, days: undefined })} ${count(v.days, "day")}` : v.unit && Number.isInteger(v.n / LENGTHS[v.unit]![1]) ? count(v.n / LENGTHS[v.unit]![1], v.unit) : long(v.n, [["year", 12], ["month", 1]]);
    case "time": return v.unit && Number.isInteger(v.n / LENGTHS[v.unit]![1]) ? count(v.n / LENGTHS[v.unit]![1], v.unit) : v.n % 1440 === 0 ? count(v.n / 1440, "day") : v.n < 2880 ? long(v.n, [["hour", 60], ["minute", 1]]) : long(v.n, [["day", 1440], ["hour", 60], ["minute", 1]]);
    case "date": return `${new Date(v.n).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(v.yearless ? {} : { year: "numeric" as const }), timeZone: "UTC" })}${v.timed ? `, ${ofDay((v.n % DAY) / 60_000)}` : ""}`;
    case "weekday": return `${upper(WEEKDAYS[Math.floor(v.n / 1440)]!)}${v.timed ? ` ${ofDay(v.n % 1440)}` : ""}`;
    case "clock": { const day = Math.floor(v.n / 1440); return `${ofDay(v.n - day * 1440)}${day === 0 ? "" : day === -1 ? " the day before" : day === 1 ? " the next day" : ` ${count(Math.abs(day), "day")} ${day < 0 ? "earlier" : "later"}`}`; }
    case "month": return `${v.to !== undefined && v.to !== v.n ? "about " : ""}${upper(MONTHS[v.n % 12]!)} ${Math.floor(v.n / 12)}`;
    default: return `${round(v.n)}${v.unit ? ` ${v.unit}` : ""}${per}`;
  }
}
/** Every plain way to write one figure, so that "1.75 hours" in the answer is known as the 105 minutes of its sum (src/facts.ts). */
export function waysToSay(v: Value): string[] {
  const out = [inWords(v), inWords({ ...v, unit: v.kind === "number" ? v.unit : undefined })];
  if (v.kind === "time") for (const [u, size] of [["minute", 1], ["hour", 60], ["day", 1440], ["week", WEEK]] as const) if (v.n / size >= 0.25) for (const d of [0, 1, 2]) { const x = round(v.n / size, d); if (Math.abs(x - v.n / size) < (d === 0 ? 1e-9 : 0.5 * 10 ** -d)) out.push(`${x} ${u}s`); }
  if (v.kind === "months") for (const [u, size] of [["month", 1], ["year", 12]] as const) if (Math.abs(round(v.n / size, 1) - v.n / size) < 1e-9) out.push(`${v.n / size} ${u}s`);
  if (v.kind === "business") out.push(`${v.n} days`);
  if (v.kind === "date") { const d = new Date(v.n); out.push(...(v.yearless ? [] : [d.toISOString().slice(0, 10)]), `day ${d.getUTCDate()}`); if (v.timed) out.push(ofDay((v.n % DAY) / 60_000)); }
  if (v.kind === "money" || v.kind === "percent") out.push(String(round(v.n)));
  if (v.kind === "money" && Math.abs(v.n * 100 - Math.round(v.n * 100)) > 1e-6) out.push(`$${round(v.n, 4)}`); // $74.175, before it is rounded
  if (v.kind === "percent") out.push(`${round(v.n, 1)}%`, `${round(v.n, 0)}%`);
  return [...new Set(out)];
}
/** The weekday of a figure that is a day, for "Friday 1 January" in the text. */
export const weekdayOf = (v: Value): string | null => (v.kind === "date" ? WEEKDAYS[new Date(v.n).getUTCDay()]! : v.kind === "weekday" ? WEEKDAYS[Math.floor(v.n / 1440)]! : null);

// ---- Can these words mean this figure? ----
type Item = { n: number; /** The word after the number. */ after: string; /** "$" or "%" beside it. */ sign: string; at: number; end: number };
/** The numbers in a text, digits and English words alike, with what stands beside each. */
function numbersIn(text: string): Item[] {
  const t = plainer(text)
    .replace(/(\d+) (?:and )?([13])\/([24])(?!\d|\/)/g, (_, a: string, b: string, c: string) => String(Number(a) + Number(b) / Number(c)))
    .replace(/\b(\w+) and (?:three|3)[ -]quarters?(?: of an?)? (\p{L}+)/gu, (m, a: string, u: string) => { const n = /^an?$/.test(a) ? NaN : WORDS[a] ?? Number(a); return Number.isNaN(n) ? m : `${n + 0.75} ${u}`; })
    .replace(new RegExp(`\\b(?:${Object.keys(WORDS).join("|")})(?:[ -](?:and )?(?:${Object.keys(WORDS).join("|")}|hundred|thousand))*\\b`, "g"), (m) => { let total = 0, part = 0, before = ""; for (const w of m.split(/[ -]/)) { if ((WORDS[w] ?? 0) >= 10 && part % 100 > 0) { before += `${total + part} `; total = part = 0; } /* "sixty four fifty", "six thirty": two numbers */ if (w === "hundred") part = (part || 1) * 100; else if (w === "thousand") { total += (part || 1) * 1000; part = 0; } else part += WORDS[w] ?? 0; } return before + String(total + part); })
    .replace(/\b(\d+) quarters of an? (\p{L}+)/gu, (_, a: string, u: string) => `${Number(a) / 4} ${u}`)
    .replace(/\b(?:a )?half (?:of )?an? (\p{L}+)/gu, "0.5 $1").replace(new RegExp(`(?<!\\band an? |\\band )\\b(?:a )?half (?=${PERIOD}s?\\b)`, "g"), "0.5 ").replace(/\b(?:a )?quarter (?:of an? )?(hours?|years?)\b/g, "0.25 $1")
    .replace(/(\d+)(?: (\p{L}+))? and an? (half|quarter)(?: (\p{L}+))?/gu, (_, a: string, u: string | undefined, f: string, w: string | undefined) => `${Number(a) + SHARES[f]!} ${u ?? w ?? ""}`)
    .replace(/\b(?:an?|one|1) (hour|week|month|year) and (?:three|3)[ -](?:quarters?)\b/g, "1.75 $1").replace(/\b(?:an?|the)? ?(hour|day|week|month|year) and an? (half|quarter)\b/g, (_, u: string, f: string) => `${1 + SHARES[f]!} ${u}`)
    .replace(/\b(?:an?|per|each|every|one|the|this|that) (?=(?:minute|hour|day|week|month|year)\b)/g, "1 ").replace(/\b(hour|week|month|year)ly\b/g, "1 $1").replace(/\bdaily\b/g, "1 day").replace(/\bfortnight\b/g, "2 weeks");
  return [...t.matchAll(/([$€£] ?)?(\d+(?:\.\d+)?)(?:st|nd|rd|th|er|º)?(k\b| grand\b)?(?:[ -]?(%|\$|€|£|[\p{L}\p{M}]+\.?))?/gu)].map((m) => ({ n: Number(m[2]) * (m[3] ? 1000 : 1), after: (m[4] ?? "").replace(/\.$/, ""), sign: (m[1] ?? "").trim() || (/^[%$€£]$/.test(m[4] ?? "") ? m[4]! : ""), at: m.index, end: m.index + m[0].length }));
}
/** Every length of time a text says, in digits or in words, as "0.5 year" or "1 month"; a rate ("per month") is none. */
export const lengthsIn = (text: string): string[] => numbersIn(flat(text).replace(/\b(?:per|each|every|once an?|this|that|the|last|next) (?=(?:minute|hour|day|week|month|year)\b)/g, "")).flatMap((i) => { const u = i.sign === "" ? unitOf(i.after) : null; const part = u === "hour" ? [60, "minutes"] as const : u === "year" ? [12, "months"] as const : null; return !u ? [] : [`${i.n} ${u}s`, ...(part && i.n > 1 && !Number.isInteger(i.n) ? [`${Math.floor(i.n)} ${u}s`, `${Math.round((i.n % 1) * part[0])} ${part[1]}`] : [])]; }); // "an hour and three quarters" is also said as 1 hour 45 minutes
const SMALL = /^(?:and|to|or|by|on|at|in|of|until|till|then|for|from|bis|a|à|y|e|et|und|o|oder|ou|hasta)$/;
/** English, going by its small words; the pages always are. */
export const isEnglish = (t: string): boolean => { const w = flat(t).match(/[\p{L}\p{M}']+/gu) ?? []; return w.length > 0 && w.filter((x) => /^(?:the|is|my|i|i'm|im|for|to|how|what|whats|what's|when|whens|does|did|and|of|on|at|it|if|can|were|you|your|we|have|has|had|much|with|from|are|will|be|not|this|that|by|till|until|he|she|they|after|before|per|or|get|need|got)$/.test(x)).length / w.length >= 0.12; };

/** "Stunden", "heures" and "ore" are hours: the units of time in the app's other languages, as the runtime knows them. */
let foreignUnits: Map<string, string> | null = null;
function inEnglishUnits(words: string): string {
  if (!foreignUnits) {
    foreignUnits = new Map();
    for (const lang of LANGUAGES) for (const unit of Object.keys(LENGTHS)) for (const n of [1, 2, 5]) for (const p of new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "long" }).formatToParts(n)) if (p.type === "unit" && /^\p{L}{2,}$/u.test(p.value.trim())) foreignUnits.set(p.value.trim().toLowerCase(), unit);
  }
  return words.replace(/[\p{L}\p{M}]+/gu, (w) => foreignUnits!.get(w) ?? foreignUnits!.get(w.replace(/n$/, "")) ?? w); // "seit 17 Jahren", "vor 3 Tagen"
}
function lengthFits(given: string, v: Value, english: boolean): boolean {
  const words = english ? given : inEnglishUnits(given);
  // "from 9 to 11", "between 2 and 4": the time from the one to the other, and never 9 hours.
  const span = v.kind === "time" ? /^(?:from |between )?(\d{1,2}) ?(?:[ap]\.?m\.? )?(?:to|till|until|and|-) ?(\d{1,2})(?: ?[ap]\.?m\.?)?$/.exec(words) : null;
  if (span) return (((Number(span[2]) - Number(span[1])) % 12) + 12) % 12 * 60 === v.n;
  const items = numbersIn(words.replace(/(?<!\d)(\d{1,2}):(\d\d)(?!\d)(?: ?h(?:ours?|rs?)?\b)?/g, "$1 hours $2 minutes")), business = /\b(?:business|working|work|weekdays?)\b/.test(words);
  const close = (n: number) => Math.abs(n - v.n) < 0.02 * Math.max(1, v.kind === "time" ? 1 : 0.1);
  const known = items.map((i, k) => unitOf(i.after) ?? (/^(?:business|working|calendar|consecutive|full|whole|more|extra|paid)$/.test(i.after) ? unitOf(/^ ?(\p{L}+)/u.exec(words.slice(words.indexOf(i.after) + i.after.length))?.[1] ?? "") : null) ?? (i.after === "" || SMALL.test(i.after) ? (items.slice(k + 1).map((x) => unitOf(x.after)).find(Boolean) ? "later" : null) : null));
  const size = (u: string): number | null => (v.kind === "business" ? (u === "day" ? 1 : u === "week" ? 5 : null) : LENGTHS[u]![0] === v.kind ? LENGTHS[u]![1] : null);
  const sizes = v.kind === "months" ? [12, 1] : v.kind === "business" ? [1] : [WEEK, 1440, 60, 1];
  // What each number can be worth: its own unit, the unit that follows a range, or any unit when none is written or it is written in another language.
  const worth = items.map((i, k) => {
    // "1 hour 30 labour": minutes, whatever stands after them.
    const before = items[k - 1]; if (v.kind === "time" && !known[k] && before && known[k - 1] === "hour" && i.sign === "" && i.at - before.end <= 1 && i.n < 60 && !/^(?:dollars?|usd|percent)$/.test(i.after)) return [i.n];
    const u = known[k]!, open = i.sign === "" && (i.after === "" || SMALL.test(i.after) || !english);
    if (u && u !== "later") { const s = size(u); return s === null || (v.kind === "business" && !business && english) ? [] : [s * i.n]; }
    return open ? sizes.map((s) => s * i.n) : [];
  });
  if (worth.some((w) => w.some(close))) return true;
  // Another language: a length in words this code does not know ("anderthalb Stunden", "eine Stunde und 30 Minuten"). A small one is believed; the visitor reads it in the sum.
  const otherKind = [...words.matchAll(/\p{L}+/gu)].map((m) => unitOf(m[0])).filter((u): u is string => u !== null);
  if (!english && v.kind !== "business" && (otherKind.length === 0 || otherKind.some((u) => size(u) !== null && size(u)! <= v.n)) && v.n <= 12 * sizes[v.kind === "months" ? 0 : 2]! && (items.length === 0 || (items.length === 1 && sizes.some((s) => s < v.n && items[0]!.n * s < v.n && items[0]!.n * s === v.n % (v.kind === "months" ? 12 : 60))))) return true;
  // "1 hora y media", "1 heure et demie": the number is there, and a word for a part of one follows that this code cannot read. A half or a quarter may be meant, nothing else.
  if (!english && v.kind !== "business" && items.some((i, k) => /\p{L}{3,}/u.test(words.slice(i.end).replace(/^\P{L}*\p{L}+/u, "").replace(/\d.*$/, "")) && !items[k + 1] && sizes.some((s) => s > 1 && [0.25, 0.5, 0.75].some((f) => close((i.n + f) * s))))) return true;
  // "from 1 January to 31 December": its two ends give the length.
  const ends = [...words.matchAll(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)? (?:of )?(\p{L}+)(?: (\d{4}))?/gu)].flatMap((m) => { const month = [...named(m[2]!, "months")]; return month.length === 1 ? [Date.UTC(Number(m[3] ?? 2025), month[0]!, Number(m[1]))] : []; });
  if (ends.length === 2) {
    const [a, b] = [new Date(ends[0]!), new Date((ends[1]! < ends[0]! ? ends[1]! + 365 * DAY : ends[1]!) + DAY)]; // both days are in it
    if (v.kind === "months" ? a.getUTCDate() === b.getUTCDate() && (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() === v.n : v.kind === "time" && [0, DAY].some((d) => (b.getTime() - a.getTime() - d) / 60_000 === v.n)) return true;
  }
  for (let i = 0; i < items.length; i++) for (const a of worth[i]!) { let sum = [a]; for (let j = i + 1; j < Math.min(items.length, i + 3); j++) { sum = sum.flatMap((s) => worth[j]!.map((b) => s + b)); if (sum.some(close)) return true; } }
  return false;
}
/** A year said in the words must be the figure's; one that is not said is this year or the one beside it, or stands elsewhere in the question. */
function yearFits(y: number, items: Item[], from: Whole): boolean {
  const said = items.filter((i) => i.sign === "" && Number.isInteger(i.n) && i.n >= 1900 && i.n < 2100).map((i) => i.n);
  return said.length > 0 ? said.includes(y) : Math.abs(y - from.today.getUTCFullYear()) <= 1 || from.all.includes(String(y));
}
type Whole = { /** The question and the quotes, flat. */ all: string; question: string; today: Date; english: boolean; /** Everything the company's pages in hand say, flat. */ pages?: string };
function dayFits(given: string, day: number, from: Whole): boolean {
  // "The Monday before Christmas", "the day after 10 March": the day is counted from the one that is named.
  const beside = new RegExp(`^(?:on )?(?:the |an? )?(${WEEKDAY}|day|week) (before|after) (.{4,})$`).exec(given);
  if (beside && named(plainer(beside[3]!), "months").size > 0) return (beside[1] === "day" ? [1] : beside[1] === "week" ? [7] : named(beside[1]!, "days").has(new Date(day).getUTCDay()) ? [1, 2, 3, 4, 5, 6, 7] : []).some((k) => dayFits(beside[3]!, day + (beside[2] === "before" ? k : -k) * DAY, from));
  const words = plainer(given);
  const d = new Date(day), items = numbersIn(words), now = Date.UTC(from.today.getUTCFullYear(), from.today.getUTCMonth(), from.today.getUTCDate()), away = Math.round((day - now) / DAY);
  const relative = /\bday before yesterday\b/.test(words) ? -2 : /\bday after tomorrow\b/.test(words) ? 2 : /\byesterday\b/.test(words) ? -1 : /\btomorrow\b/.test(words) ? 1 : /\b(?:today|now|tonight|this (?:morning|afternoon|evening))\b/.test(words) ? 0 : null;
  if (relative !== null && away === relative) return true;
  // "3 weeks ago", "in 10 days".
  if (/\bago\b|\bin \d|\bsince\b|\bfrom now\b/.test(words) && (lengthFits(words, { kind: "time", n: Math.abs(away) * 1440 }, true) || items.some((i) => { const u = unitOf(i.after), s = /\bago\b/.test(words) ? -1 : 1; return u !== null && LENGTHS[u]![0] === "months" && Date.UTC(from.today.getUTCFullYear(), from.today.getUTCMonth() + s * i.n * LENGTHS[u]![1], from.today.getUTCDate()) === day; }))) return true;
  const months = named(words, "months"), weekdays = named(words, "days");
  if (months.size > 0 && !months.has(d.getUTCMonth())) return false;
  const numeric = /(?<!\d)(\d{1,4})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?!\d)/.exec(words);
  if (numeric && months.size === 0) {
    const [a, b, c] = numeric.slice(1).map((x) => (x === undefined ? undefined : Number(x))) as [number, number, number | undefined], [x, y, z] = a > 31 ? [b, c ?? 0, a] : [a, b, c];
    return ((x === d.getUTCDate() && y === d.getUTCMonth() + 1) || (y === d.getUTCDate() && x === d.getUTCMonth() + 1)) && (z === undefined ? yearFits(d.getUTCFullYear(), [], from) : z === (z < 100 ? d.getUTCFullYear() % 100 : d.getUTCFullYear()));
  }
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() === d.getUTCDate();
  if (items.some((i) => i.sign === "" && i.n === d.getUTCDate() && !unitOf(i.after))) return (months.size > 0 || !from.english || Math.abs(away) <= 45) && yearFits(d.getUTCFullYear(), items.filter((i) => i.n !== d.getUTCDate()), from);
  // The first or the last day of a month or a year that is named; a day of the week near today.
  const edge = (/\b(?:end|last)\b/.test(words) && last) || (/\b(?:start|beginning|first|early)\b/.test(words) && d.getUTCDate() === 1);
  if (edge && (months.size > 0 || (/\byear\b/.test(words) && [0, 11].includes(d.getUTCMonth())) || /\bmonth\b/.test(words))) return yearFits(d.getUTCFullYear(), items, from);
  return items.length === 0 && months.size === 0 && weekdays.has(d.getUTCDay()) && Math.abs(away) <= 14;
}
/** Only a month or a year is named, and the figure is its first or last day: a limit ("by 30 June at the latest"), never the day itself. */
export function isEdge(given: string, v: Value, from: Whole): boolean {
  if (v.kind !== "date" || v.timed) return false;
  const words = flat(given), d = new Date(v.n), items = numbersIn(words), months = named(words, "months"), first = d.getUTCDate() === 1, last = new Date(v.n + DAY).getUTCDate() === 1;
  if (!(first || last) || namedByMonth(words) || items.some((i) => i.sign !== "" || i.n < 1900 || i.n >= 2100) || !yearFits(d.getUTCFullYear(), items, from)) return false;
  return months.size > 0 ? months.has(d.getUTCMonth()) : items.length === 1 && d.getUTCMonth() === (first ? 0 : 11) && !otherWords(words, /^(?:the|year|during|sometime|some|time|back|end|start|since|from|around|about|job|repair|visit|in|of)$/);
}
/** A day that has a month in its name ("April Fools' Day", "May Day", "the August bank holiday"): the month is not all that was said. */
const namedByMonth = (words: string): boolean => [...words.matchAll(/(\p{L}+)(?= (?:(?!(?:one|some|any|an?|the|each|every|first|last|same|next|other)\b)[\p{L}']+ )?(?:day|bank holiday)\b)/gu)].some((m) => named(m[1]!, "months").size > 0);
/** "10-12", "from 9 am": an hour, or a window, and no word of its day. The hour is the first one. */
const onlyHour = (words: string): string | null => /^(?:at |from |between )?(\d{1,2}(?:[:.]\d\d)? ?(?:[ap]\.?m\.?)?)(?: ?(?:-|to|and|until|till) ?\d{1,2}(?:[:.]\d\d)? ?(?:[ap]\.?m\.?)?)?$/.exec(words)?.[1] ?? null;
/** The weekdays a question names. In an English one the short names of other languages ("do" is a German Thursday) are none. */
const daysAsked = (question: string): Set<number> => (isEnglish(question) ? new Set([...flat(question).matchAll(new RegExp(`\\b(?:${WEEKDAY}|tue|wedne?|thurs?)s?\\b`, "g"))].map((m) => WEEKDAYS.findIndex((d) => d.startsWith(m[0].slice(0, 3))))) : named(flat(question), "days"));
/** Words that name something, beside numbers and those of this list. */
const otherWords = (words: string, not: RegExp): boolean => (words.match(/[\p{L}\p{M}']+/gu) ?? []).some((w) => w.length > 2 && !not.test(w));
/** The visitor's own words, where `wordsFit` could not find the figure: may it still be meant ("christmas eve 2025", "1.200 dollars", "hour and ten")? Only when they say no other figure: another month, weekday,
 *  day, year, hour or amount refuses it, and so does an amount, a share or an hour that is not there at all, which is how a figure of the company's would come in. A day must have a name: words that the company's own pages use too ("my repair", "the visit")
 *  name none. The visitor is then shown how it was read. */
export function mayMean(given: string, v: Value, from: Whole): boolean {
  const words = flat(given), items = numbersIn(words), bare = items.filter((i) => i.sign === "" && !unitOf(i.after)), alone = items.filter((i) => i.sign === "" && (i.after === "" || SMALL.test(i.after))), year = from.today.getUTCFullYear(), notOne = (l: number[]) => l.filter((n) => n !== 1).sort((a, b) => a - b).join();
  if (items.some((i) => i.sign === "%")) return false;
  /** A word of the pages, in one of its forms: "repair" for "repaired". "Tomoz" is none, though "tomorrow" is there. */
  const known = (w: string) => pageWords(from.pages ?? from.all).some((p) => p.startsWith(w) || (p.length > 3 && w.startsWith(p) && w.length - p.length <= 3) || (w.length > 6 && p.startsWith(w.slice(0, -3))));
  const hourFits = (at: number) => clockFits(words, at) || saysHour(words, at, from.english);
  switch (v.kind) {
    case "clock": return v.n >= 0 && v.n < 1440 && saysHour(words, v.n, from.english);
    case "weekday": return Boolean(v.timed) && named(words, "days").has(Math.floor(v.n / 1440)) && saysHour(words, v.n % 1440, from.english);
    case "date": case "month": {
      const d = v.kind === "date" ? new Date(v.n) : new Date(Date.UTC(Math.floor(v.n / 12), v.n % 12, 1)), at = v.timed ? (v.n % DAY) / 60_000 : null, months = named(words, "months"), days = named(words, "days");
      if (/\b(?:today|tonight|tomorrow|yesterday|now|ago|spring|summer|autumn|fall|winter)\b/.test(words) || !(namedByMonth(words) || (words.match(/[\p{L}\p{M}]+/gu) ?? []).some((w) => w.length > 3 && !/^(?:morning|afternoon|evening|night|noon|midday|midnight|this|that|last|next|year|month|week)$/.test(w) && !known(w)))) return false;
      if (months.size > 0 && !(v.kind === "date" && (days.size > 0 || namedByMonth(words)) && months.has(d.getUTCMonth()))) return false; // a month without its day is a limit (`isEdge`)
      if (days.size > 0 && v.kind === "date" && !days.has(d.getUTCDay())) return false;
      if (at !== null && !hourFits(at) && (/\d ?(?:[ap]\.?m\b|[:h]\d\d)/.test(words) || !clockFits(from.question, at))) return false;
      const hours = at === null ? [] : [Math.floor(at / 60), Math.floor(at / 60) % 12 || 12, at % 60], spoken = at !== null && saysHour(words, at, from.english);
      return spoken || bare.filter((i) => !/^\d\p{L}{3,}/u.test(words.slice(i.at))).every((i) => i.n === d.getUTCFullYear() || i.n === d.getUTCFullYear() % 100 || (v.kind === "date" && i.n === d.getUTCDate()) || (days.size > 0 && i.n <= 5) || hours.includes(i.n));
    }
    case "money": return [...words.matchAll(/(?<![\d.])\d{1,3}(?:[.' ]\d{3})+(?![\d.])/g)].some((m) => Number(m[0].replace(/\D/g, "")) === v.n);
    case "number": return !v.unit && v.n >= 1950 && v.n <= year + 1 && bare.length === 1 && bare[0]!.n === v.n % 100; // "back in '08"
    case "months": if (v.unit === "year" && bare.length === 1 && bare[0]!.n >= 1950 && Math.abs(year - bare[0]!.n - v.n / 12) <= 1) return true; // its age, from the year it was bought
    // fall through
    case "time": { const units = (words.match(/\p{L}+/gu) ?? []).map(unitOf).filter((u): u is string => u !== null), said = inWords({ ...v, unit: undefined }).match(/\d+(?:\.\d+)?/g)!.map(Number); return alone.length > 0 && units.some((u) => LENGTHS[u]![0] === v.kind) && notOne(items.map((i) => i.n)) === notOne(said); }
    default: return false;
  }
}
let pageList: { of: string; words: string[] } | null = null;
function pageWords(pages: string): string[] { if (pageList?.of !== pages) pageList = { of: pages, words: [...new Set(pages.match(/[\p{L}\p{M}]{3,}/gu) ?? [])] }; return pageList.words; }
/** An hour told in words, both its numbers there and no other: "ten past 2", "20 to 4". In another language the numbers may be words ("viertel nach zwei"): believed for an hour that is not a full one, and shown as it was read. */
function saysHour(words: string, minutes: number, english: boolean): boolean {
  const h = Math.floor(minutes / 60), min = minutes % 60, items = numbersIn(words).filter((i) => i.sign === "" && unitOf(i.after) === null), said = items.map((i) => i.n);
  if (min === 0) return false;
  if (said.length === 0) return !english && (words.match(/\p{L}+/gu) ?? []).length >= 3;
  const next = english ? /\b(?:to|till?|before)\b/.test(words) : null, is = (hour: number, rest: number) => said.length === 2 && said.some((n) => n % 12 === hour % 12 && n <= 24) && said.includes(rest) && !(/\b[ap]\.?m\b/.test(words) && !clockFits(words, hour * 60));
  return (next !== true && is(h, min)) || (next !== false && is(h + 1, 60 - min));
}
function clockFits(words: string, minutes: number): boolean {
  const h = Math.floor(minutes / 60), min = minutes % 60, items = numbersIn(words);
  if (!/\d/.test(words) && items.length === 2 && items[0]!.after === "" && items[0]!.n <= 12 && items[1]!.n < 60) return items[0]!.n % 12 === h % 12 && items[1]!.n === min; // "six thirty"
  if (/\b(?:noon|midday|mittags?|midi|mediodia|mezzogiorno)\b/.test(unaccented(words)) && minutes === 720) return true;
  if (/\b(?:midnight|mitternacht|minuit|medianoche|mezzanotte)\b/.test(unaccented(words)) && minutes === 0) return true;
  // "9.30", "0930", "14h30", "half past nine", "halb zehn", "quarter to six".
  for (const m of words.matchAll(/(?<!\d)(\d{1,2})(?: ?(?:[:.h]|uhr| (?=\d\d(?!\d))) ?(\d\d)|(\d\d))?(?!\d)(?: ?-? ?([ap])\.?m\b)?/g)) {
    const said = Number(m[1]), rest = Number(m[2] ?? m[3] ?? 0);
    if (m[4] && ((said % 12) + (m[4] === "p" ? 12 : 0)) !== h) continue;
    if (said !== h && said % 12 !== h % 12) continue;
    if (said > 12 && said !== h && said !== 24) continue;
    if (rest === min || (rest === 0 && /\bhalf\b|\bquarter\b|\bmedia\b|\bdemie\b|\bmezza\b/.test(words) && [15, 30].includes(min))) return true;
  }
  return items.some((i) => (i.n === h || i.n % 12 === h % 12) && min === 0 && i.n <= 24 && !(i.n > 12 && i.n !== h && i.n !== 24)) && !/\b[ap]\.?m\b/.test(words) ? true
    : /\b(?:half|quarter)\b|\bhalb\b|\bviertel\b/.test(words) && items.some((i) => [h % 12 || 12, (h + 1) % 12 || 12].includes(i.n % 12 || 12)) && [15, 30, 45].includes(min);
}

/** "27 dollars 80", "sixty four fifty", "one fifty": an amount in two numbers, its digits in their order. Null when the words are not of that form. */
function inTwo(items: Item[]): number[] | null {
  const [a, b] = items; if (items.length !== 2 || !/^(?:dollars?|bucks|euros?|)$/.test(a!.after) || !/^(?:dollars?|bucks|cents?|)$/.test(b!.after) || ![a!, b!].every((i) => Number.isInteger(i.n)) || b!.n < 10 || b!.n > 99 || (a!.sign === "%" || b!.sign !== "")) return null;
  return a!.after || a!.sign || a!.n >= 10 ? [a!.n + b!.n / 100] : [a!.n * 100 + b!.n, a!.n + b!.n / 100];
}
/** How old the visitor says something is, in years: "16 years old", "18-yr-old", "from 2004", "seit 17 Jahren". A length of time that is no age ("the last 20 years") does no harm: it only brings a passage more. */
export function yearsOld(question: string, today = new Date()): number | null {
  const t = plainer(flat(question)), year = today.getUTCFullYear(), said = numbersIn(isEnglish(t) ? t : inEnglishUnits(t)).filter((i) => i.sign === "");
  const ages = [...said.filter((i) => unitOf(i.after) === "year").map((i) => i.n), ...said.filter((i) => Number.isInteger(i.n) && i.n >= 1950 && i.n < year).map((i) => year - i.n)];
  return ages.length > 0 ? Math.max(...ages) : null;
}
/** How many of one unit of time make another ("a week if I run it every day", "in a year"), as 60 minutes make an hour: it changes a rate and says nothing about the company. Only where the question asks for the
 *  larger one, in any of the app's languages. A month has no fixed number of days, so the days it was counted with stand in the sum. A price needs to be paid each time: "every", or the smaller unit. */
export function unitsIn(v: Value, question: string, price: boolean): Value | null {
  const t = plainer(flat(question)), known = new Set([...inEnglishUnits(t).matchAll(/\p{L}+/gu)].map((m) => unitOf(m[0]) ?? ({ daily: "day", weekly: "week", monthly: "month", yearly: "year", annual: "year", annually: "year" } as Record<string, string>)[m[0]]));
  const plain = v.kind === "number" && (!v.unit || unitOf(v.unit) !== null), as = (unit: string) => (v.kind === "number" ? (plain && (!v.unit || unitOf(v.unit) === unit) ? v.n : null) : v.kind === LENGTHS[unit]![0] && v.unit === unit ? v.n / LENGTHS[unit]![1] : null);
  for (const [large, small, fits] of [["week", "day", [7]], ["month", "day", [28, 29, 30, 31]], ["year", "day", [365, 366]], ["year", "week", [52]], ["year", "month", [12]]] as const) {
    const n = as(small);
    if (n !== null && (fits as readonly number[]).includes(n) && known.has(large) && (!price || known.has(small) || /\b(?:every|each|once|twice|times)\b/.test(t))) return { kind: LENGTHS[small]![0], n: n * LENGTHS[small]![1], unit: small };
  }
  return null;
}
/** Can these words, copied from a quote or from the question, mean this figure? They must hold its number, and may not say another unit, month, year or half of the day. */
export function wordsFit(given: string, v: Value, from: Whole): boolean {
  const words = flat(given), items = numbersIn(words);
  const has = (n: number, not: RegExp) => items.some((i) => Math.abs(i.n - n) < 1e-9 && !not.test(i.sign) && !(i.sign === "" && not.test(i.after)));
  switch (v.kind) {
    // A price typed without its sign ("the part costs 212") is money; "212%" and "212 minutes" are not.
    case "money": { const two = inTwo(items); if (two) return two.some((n) => Math.abs(n - v.n) < 1e-9); } return (!from.english && numbersIn(words.replace(/(\d) (?=\d{3}(?!\d))/g, "$1")).some((i) => Math.abs(i.n - v.n) < 1e-9 && /^[$€£]$/.test(i.sign))) || (!from.english && [...words.matchAll(/(?<![\d.])\d{1,3}(?:\.\d{3})+(?![\d.])/g)].some((m) => Number(m[0].replace(/\./g, "")) === v.n)) || items.some((i) => (Math.abs(i.n - v.n) < 1e-9) && i.sign !== "%" && !(i.sign === "" && unitOf(i.after) !== null)) || (v.n === 0 && /\b(?:free|nothing|no)\b/.test(words));
    // "more than 10% above the quote" is anything over 110% of it, "20% off" leaves 80%.
    case "percent": return has(v.n, /^[$€£]$/) || items.some((i) => i.sign === "%" && ((/\b(?:above|on top|extra|higher|increase|added)\b/.test(words) && Math.abs(100 + i.n - v.n) < 1e-9) || (/\b(?:off|less|discount|below|lower|cheaper)\b/.test(words) && Math.abs(100 - i.n - v.n) < 1e-9))) || [...words.matchAll(/(?<![\d/.])(\d{1,2}) ?(?:\/|in|out of) ?(\d{1,2}|one|two|three|four|five|six|eight|ten)(?![\d/])/g)].some((m) => Math.abs((Number(m[1]) / (WORDS[m[2]!] ?? Number(m[2]))) * 100 - v.n) < 0.4) || (/\bone in (\w+)\b/.test(words) && Math.abs(100 / (WORDS[/\bone in (\w+)\b/.exec(words)![1]!] ?? NaN) - v.n) < 0.4) || v.n === 100 || Object.entries(SHARES).some(([w, x]) => new RegExp(`\\b${w}\\b`).test(words) && Math.abs(x * 100 - v.n) < 0.4) || (/\b(?:three|3)[ -]quarters\b/.test(words) && v.n === 75) || items.some((i) => (i.after === "times" || (i.n < 1 && i.sign === "")) && Math.abs(i.n * 100 - v.n) < 1e-9);
    case "number": { const unit = v.per && v.unit ? unitOf(v.unit.split(" ").at(-1)!) : null; if (unit) return lengthFits(words, { kind: LENGTHS[unit]![0], n: v.n * LENGTHS[unit]![1], unit }, from.english); } // "4 hours per week"
      return v.n === 1 || (!v.unit && ["minute", "hour", "day", "week", "month", "year"].some((unit) => lengthFits(words, { kind: LENGTHS[unit]![0], n: v.n * LENGTHS[unit]![1], unit }, from.english))) || (words.match(/[a-z]+/g) ?? []).some((w) => SHARES[w] !== undefined && SHARES[w]! < 1 && Math.abs(SHARES[w]! * v.n - 1) < 1e-9) || items.some((i) => Math.abs(i.n - v.n) < 1e-9) || (words.match(/[a-z]+/g) ?? []).some((w) => COUNTS[w] === v.n || (SHARES[w] !== undefined && Math.abs(SHARES[w]! - v.n) < 0.005)) || (v.n === 2 && (words.match(/ (?:and|&|\+|plus|und|y|et|e) /g) ?? []).length === 1) || (!from.english && items.length === 0 && Number.isInteger(v.n) && v.n <= 12);
    case "time": case "months": case "business": return lengthFits(words, v, from.english) && (!v.days || lengthFits(words, { kind: "time", n: v.days * 1440 }, from.english));
    // The hour stands in the page's window and the day in the question.
    case "date": { const hour = v.timed ? onlyHour(words) : null; if (hour && clockFits(hour, (v.n % DAY) / 60_000) && dayFits(from.question, Math.floor(v.n / DAY) * DAY, from)) return true; }
      return (dayFits(words, Math.floor(v.n / DAY) * DAY, from) || (v.timed === true && Math.floor(v.n / DAY) === Math.floor(from.today.getTime() / DAY) && named(words, "months").size === 0 && named(words, "days").size === 0 && !/\b(?:tomorrow|yesterday|ago|next|last)\b/.test(words))) && (!v.timed || clockFits(words, (v.n % DAY) / 60_000) || (!/\d ?(?:[ap]\.?m\b|[:h]\d\d)/.test(words) && clockFits(from.all, (v.n % DAY) / 60_000)));
    case "month": { const m = named(words, "months"), y = Math.floor(v.n / 12), now = from.today.getUTCFullYear() * 12 + from.today.getUTCMonth(); return m.size > 0 ? m.has(v.n % 12) && yearFits(y, items, from) : (/\blast month\b/.test(words) && v.n === now - 1) || (/\bthis month\b/.test(words) && v.n === now) || (/\bnext month\b/.test(words) && v.n === now + 1) || (!from.english && items.length > 0 && yearFits(y, items, from)); }
    case "clock": return clockFits(words, ((v.n % 1440) + 1440) % 1440);
    case "weekday": { const at = Math.floor(v.n / 1440), days = named(words, "days"), now = from.today.getUTCDay(), hour = v.timed ? onlyHour(words) : null, asked = hour ? daysAsked(from.question) : days; if (hour && asked.size === 1 && asked.has(at) && clockFits(hour, v.n % 1440)) return true; return (days.size > 0 ? days.has(at) : (/\btomorrow\b/.test(words) && at === (now + 1) % 7) || (/\b(?:today|now|tonight)\b/.test(words) && at === now)) && (!v.timed || clockFits(words, v.n % 1440) || (items.length === 0 && clockFits(from.all, v.n % 1440))); }
    default: return false;
  }
}
