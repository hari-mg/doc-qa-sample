// The figures check (review finding 2): a real quote proves its own words, not the sentence beside it. So every figure in a sentence (number, price,
// percentage, date, time, phone number, web or email address, "free", a weekday) must be shown by that sentence's quotes. Pure; used by verify.ts.
import { isEnglish, lengthsIn } from "./figures.ts";

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const UNIT = "(?:business |working |calendar |consecutive )?(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY = DAYS.join("|");
/** "free" as a price, in any words; not "trouble-free", "feel free", "free to decline" or a free time slot. */
const SAYS_FREE = /(?<![-\w])(?<!feel )(?<!(?:window|slot|space|time) (?:is|are) )(?<!\b(?:a|an|any) (?:visit|appointment|slot|technician) )free(?!-|\w| (?:from|up|to|time|slot|space|window)\b)|(?<![-\w])free of (?:charge|cost)\b|\b(?!not charged (?:it |for it )?(?:until|before|separately|per|as|twice|again|on top|a second time)\b|not an? (?:extra|additional|separate)\b)(?:no|without|not) (?:any )?(?:(?!of\b|the\b)[\w-]+ ){0,2}(?:fees?|costs?|charges?|charged)\b|\b(?:pay|costs?|charged?)(?: you)? nothing\b/;
/** What a quote may say instead of "free" and still prove it (a table's cell can read "Nothing."). "Not included" and "cannot be waived" do not. */
const NO_CHARGE = /(?<!not be )\bwaived?\b|(?<!not )\bincluded in (?:[\w-]+ ){0,3}(?:fee|price|cost|charge)\b|\bnothing(?:\.(?= |$)|$)|\$0\b|\bat our (?:cost|expense)\b|\b(?:do|does) not carry an? (?:[\w-]+ ){0,2}(?:fee|charge)\b/;
/** A clause that denies something, in the languages visitors used most; it may repeat the visitor's own figure to deny it. */
const DENIES = /(?<![\w'])(?:no|not|none|never|nor|cannot|\w+n't|nein|nicht|kein\w*|non|pas|nunca|não|too late)(?![\w'])/;
const NOT_A_DENIAL = /\bno (?:problem|worries|doubt)\b|\bnot (?:just|only)\b/g;
const denied = (claim: string, words: string): boolean => claim.split(/[,;:.!?](?= |$)| but /).some((c) => c.includes(words) && DENIES.test(c.replace(NOT_A_DENIAL, "")));

const flat = (t: string): string => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, "-").replace(/\s+/g, " ").replace(/(\d)\.(?=\d{3},\d\d\b)/g, "$1").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/(\d),(?=\d{1,2}(?![\d,.]))/g, "$1."); // "1.068,50" and "59,50" in other languages

const WHO_FOR = new RegExp(`\\b(?:older|newer|younger) than \\d+ ${UNIT}\\b|\\b(?:over|more than) \\d+ ${UNIT} old\\b`, "g");
/** "over 15 years old" is "older than 15 years". */
const asPage = (m: string) => m.replace(/^(?:over|more than) (.+) old$/, "older than $1");

/** The words of a question that only guesses at a figure of ours ("so is labour covered for 5 years?"), and says nothing of the visitor's own case. */
const GUESSING = new RegExp(`^(?:is|it|its|it's|isn't|are|aren't|the|a|an|my|your|our|for|to|of|until|till|up|so|then|and|or|not|really|right|correct|true|that|this|still|just|only|about|you|i|we|do|does|don't|doesn't|did|have|has|get|got|said|say|told|heard|thought|think|be|me|was|will|there|yes|no|ok|okay|good|valid|open|closed?|cover(?:ed|s|age)?|warranty|guarantee|labou?r|parts?|quote|refund|fee|price|costs?|charged?|limit|minutes?|mins?|hours?|days?|weeks?|months?|years?|business|working|${MONTHS.join("|")}|${DAY}|ist|es|sind|est|ce|c'est|son|è|sono|jahre?|monate?|tage?|stunden?|ans?|mois|jours?|heures?|años?|meses|días?|horas?|anni?|mesi|giorni?|ore)$`);
/** The word before and the word after a figure, everywhere it stands in a text. */
const besides = (t: string, shown: string): [string, string][] => [...t.matchAll(new RegExp(`(?<![\\d.])${shown.replace(/[.$+*?()[\]{}|\\^]/g, "\\$&")}(?!\\d|\\.\\d)`, "g"))].map((m) => [/([\p{L}\d']+)[^\p{L}\d']*$/u.exec(t.slice(0, m.index))?.[1] ?? "", /^[^\p{L}\d']*([\p{L}\d']+)/u.exec(t.slice(m.index + m[0].length))?.[1] ?? ""]);

type Kind = "contact" | "money" | "percent" | "time" | "length" | "date" | "code" | "number" | "free";
type Fact = { kind: Kind; value: string; shown: string; /** What else the same words can mean, as a key: "24 heures" is a length more often than a time of day. */ or?: string };

const TENS_AND_UNITS = `(?:${Object.keys(WORDS).join("|")})`;
const IN_WORDS = new RegExp(`\\b((?:a |one )?(?:${TENS_AND_UNITS}|hundred|thousand)(?:[ -](?:and )?(?:${TENS_AND_UNITS}|hundred|thousand))*)(?=[ -](?:us )?(?:dollars?|usd|sgd|percent|per cent|${UNIT})\\b)`, "g");
/** "one hundred and nineteen dollars" as 119 dollars; "half an hour" as 30 minutes; "half the fee" as 50%. */
const wordsToFigures = (t: string): string => t
  .replace(/\bhalf an hour\b/g, "30 minutes")
  .replace(/\b(?:a|one) year and a half\b/g, "18 months")
  // "a week" is a length after these words; "$95 an hour" and "once a year" are rates.
  .replace(/\b(have|within|takes?|lasts?) an? (?:full |whole )?(?=(?:minute|hour|day|week|month|year)\b)/g, "$1 1 ")
  .replace(/\bfor an? (?:full |whole )?(?=(?:day|week|month|year)\b)/g, "for 1 ")
  .replace(/\bhalf(?: of)?(?: (?:the|that|this|your|our))?(?: [\w-]+)? (?:price|fee|cost|charge)\b/g, "50%")
  .replace(IN_WORDS, (m) => {
    let total = 0, part = 0;
    for (const w of m.split(/[ -]/)) {
      if (w === "hundred") part = (part || 1) * 100;
      else if (w === "thousand") { total += (part || 1) * 1000; part = 0; } else part += WORDS[w] ?? 0;
    }
    return String(total + part);
  });

/** The days of the week a text names, ranges written out. A page may also say "weekdays" or "every day"; in an answer those words name no single day. */
function daysIn(input: string, page: boolean): Map<string, string> {
  const t = flat(input.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:r?s)?\b\.?/g, (_, d: string) => DAYS.find((x) => x.startsWith(d.toLowerCase()))!));
  const out = new Map<string, string>();
  const range = (from: number, to: number, shown: string) => { for (let i = from; ; i = (i + 1) % 7) { if (!out.has(DAYS[i]!)) out.set(DAYS[i]!, shown); if (i === to) break; } };
  for (const m of t.matchAll(new RegExp(`\\b(${DAY})s?\\b`, "g"))) out.set(m[1]!, m[0]);
  for (const m of t.matchAll(new RegExp(`\\b(${DAY})s? ?(?:to|-|through|until|till) ?(${DAY})s?\\b`, "g"))) range(DAYS.indexOf(m[1]!), DAYS.indexOf(m[2]!), m[0]);
  if (page && /\bweekdays?\b/.test(t)) range(1, 5, "weekdays");
  if (page && /\bweekends?\b/.test(t)) range(6, 0, "weekend");
  if (page && /\b(?:every day|any day|(?:7|seven) days a week|any ?time of day|any ?time,? including)\b/.test(t)) range(0, 6, "every day");
  return out;
}

/** "1. Turn it off. 2. Clean it.": the numbers of a list, counted from 1, are not figures. */
function withoutListNumbers(t: string): string {
  const marks = [...t.matchAll(/(?<=^|\s)(\d{1,2})[.)](?=\s)/g)];
  const ours: number[] = [];
  for (const m of marks) if (Number(m[1]) === ours.length + 1) ours.push(m.index);
  if (ours.length < 2) return t;
  return t.replace(/(?<=^|\s)\d{1,2}[.)](?=\s)/g, (m, at: number) => (ours.includes(at) ? ";" : m));
}

const ENDINGS = "com|org|net|io|co|example|info|biz|shop|site|online|app|dev|sg|in|uk|us|eu|de|fr";
/** Every figure in a text, each in one plain form, so "one year" and "12 months", or "18:00" and "6 pm", compare equal. `anyAddress`: any "name.ending" is a web address (an answer), not only the common endings (a page, where a missing space after a full stop looks the same). */
function factsIn(input: string, anyAddress = false): Fact[] {
  let s = wordsToFigures(flat(input));
  if (anyAddress) s = s.replace(/ ?(?:\(dot\)|\[dot\]| dot ) ?(?=(?:com|org|net|info|help|support|site|shop|online|app|xyz|top|link|click|live|pay)\b)/g, ".");
  const out: Fact[] = [];
  const take = (re: RegExp, make: (m: RegExpExecArray) => Omit<Fact, "shown"> | Omit<Fact, "shown">[] | null) => {
    s = s.replace(re, (...a) => {
      const m = a.slice(0, a.findIndex((x) => typeof x === "number")) as unknown as RegExpExecArray;
      const made = make(m);
      if (!made) return m[0]!;
      for (const f of Array.isArray(made) ? made : [made]) out.push({ ...f, shown: m[0]!.trim() });
      return " ; ";
    });
  };
  const digits = (t: string) => t.replace(/\D/g, "");
  const n = (t: string) => String(Number(t));
  // Addresses and phone numbers first, so their parts are not read as anything else.
  take(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => ({ kind: "contact", value: m[0]! }));
  take(/\b(?:https?:\/\/|www\.)\S+/g, (m) => ({ kind: "contact", value: m[0]!.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[).,;!?'"]+$/, "") }));
  take(new RegExp(`\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${anyAddress ? "[a-z]{2,}" : ENDINGS})\\b(?:\\/\\S*)?`, "g"), (m) => ({ kind: "contact", value: m[0]!.replace(/[).,;!?'"]+$/, "") }));
  take(/(?<![\w$.])\+?\(?\d[\d ().-]{5,}\d(?![\w%])/g, (m) => (digits(m[0]!).length >= 7 && !/^\(?\d+\.\d\d(?:[ ()]+\d+\.\d\d)*(?:[ ()]+\d+(?:\.\d)?)?$/.test(m[0]!) && !/\b(?:19|20)\d\d-\d\d-\d\d\b/.test(m[0]!) ? { kind: "contact", value: digits(m[0]!) } : null));
  // Dates: 3 March 2026, March 3, 2026-03-03.
  const M = MONTHS.map((x) => `${x}|${x.slice(0, 3)}`).join("|");
  const month = (t: string) => String(MONTHS.findIndex((x) => x.startsWith(t.slice(0, 3))) + 1);
  take(/\b((?:19|20)\d\d)-(\d\d)-(\d\d)\b/g, (m) => [{ kind: "date", value: `${n(m[2]!)}/${n(m[3]!)}` }, { kind: "number", value: m[1]! }]);
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${M})\\b`, "g"), (m) => ({ kind: "date", value: `${month(m[2]!)}/${n(m[1]!)}` }));
  take(new RegExp(`\\b(${M})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:| ?(?:am|pm))`, "g"), (m) => ({ kind: "date", value: `${month(m[1]!)}/${n(m[2]!)}` }));
  // A date in another language: the day and the year are read, the month's name is not.
  take(/\b(\d{1,2})(?:er|\.|º|°)? (?:de )?(?!and\b|or\b|to\b|in\b)[a-zà-ÿ]{3,10}\.? (?:de |del )?((?:19|20)\d\d)\b/g, (m) => [{ kind: "date", value: `day ${n(m[1]!)}` }, { kind: "number", value: m[2]! }]);
  // Times of day: 8 am, 8:30 pm, 18:00.
  const clock = (h: string, min: string | undefined, half: string | undefined) => { let hour = Number(h) % (half ? 12 : 24); if (half?.startsWith("p")) hour += 12; return `${hour}:${min ?? "00"}`; };
  take(/\b(\d{1,2})(?:[:.](\d\d))? ?-? ?(a\.?m\b\.?|p\.?m\b\.?)/g, (m) => ({ kind: "time", value: clock(m[1]!, m[2], m[3]) }));
  take(/\b(\d+\.\d+) ?heures?\b/g, (m) => ({ kind: "length", value: `${Number(m[1]) * 60} min` }));
  take(/\b(\d{1,3}) ?(uhr|heures?)\b/g, (m) => ({ kind: "time", value: clock(m[1]!, undefined, undefined), ...(m[2] === "uhr" ? {} : { or: `length:${Number(m[1]) * 60} min` }) }));
  take(/\b(\d{1,2}):(\d\d)\b/g, (m) => ({ kind: "time", value: clock(m[1]!, m[2], undefined) }));
  take(/\b(?:noon|midday)\b/g, () => ({ kind: "time", value: "12:00" }));
  // Money and percentages.
  take(/(?:us|s)?\$ ?(\d+(?:\.\d+)?)/g, (m) => ({ kind: "money", value: n(m[1]!) }));
  take(/\b(\d+(?:\.\d+)?) ?(?:usd|sgd|us dollars?|dollars?)\b/g, (m) => ({ kind: "money", value: n(m[1]!) }));
  take(/\b(\d+(?:\.\d+)?) ?(?:%|per ?cent\b)/g, (m) => ({ kind: "percent", value: n(m[1]!) }));
  // Lengths of time, in one unit each: "5 to 10 days" gives both ends.
  const W = Object.keys(WORDS).join("|");
  const amount = (t: string) => WORDS[t] ?? Number(t);
  const length = (v: string, unit: string) => {
    const u = unit.replace(/^(business|working|calendar|consecutive) /, ""), x = amount(v);
    if (/^y/.test(u)) return `${x * 12} months`;
    if (/^mo/.test(u)) return `${x} months`;
    const minutes = x * (/^w/.test(u) ? 10_080 : /^d/.test(u) ? 1440 : /^h/.test(u) ? 60 : 1);
    return `${minutes} min`;
  };
  take(new RegExp(`\\b((?!(?:19|20)\\d\\d (?:to|and|or) )\\d+(?:\\.\\d+)?|${W})(?: ?(?:-|to|and|or) ?(\\d+(?:\\.\\d+)?|${W}))?[ -]?(${UNIT})\\b`, "g"), (m) => [m[1], m[2]].filter((x): x is string => x !== undefined).map((x) => ({ kind: "length" as const, value: length(x, m[3]!) })));
  // Codes such as E24, then whatever numbers are left. A number stuck to letters ("7kg") counts as the number.
  take(/\b[a-z]{1,4}-?\d{1,4}\b/g, (m) => ({ kind: "code", value: m[0]!.replace("-", "") }));
  take(/\d+(?:\.\d+)?/g, (m) => ({ kind: "number", value: n(m[0]!) }));
  if (SAYS_FREE.test(flat(input))) out.push({ kind: "free", value: "free", shown: "free" });
  return out;
}

/** The hours of a timetable of windows ("8-10, 10-12, 12-2"), as times of the day: a page prints them without am and pm. Three windows in a row, so that "8-10 days" is none. */
function windowHours(page: string): string {
  return [...flat(page).matchAll(/(?<![\d.$-])\d{1,2}-\d{1,2}(?:, ?\d{1,2}-\d{1,2}){2,}(?![\d.%-]| ?[a-z]*(?:minutes|hours|days|weeks|months|years)\b)/g)].flatMap((m) => m[0].match(/\d+/g)!.map(Number)).filter((h) => h >= 1 && h <= 12).map((h) => `${h} ${h >= 7 && h < 12 ? "am" : "pm"}`).join(" ; ");
}

/**
 * The figures of `text` that its quotes do not show, as the sentence wrote them. Other places may supply a figure: the title of a cited document
 * ("version 3 (2026)"), and the visitor's own question: a code always; a plain number, a length of time, a date or a time
 * only where the clause denies it, says it back as "old" or "ago", or the sentence also gives a quoted figure, so "Is it covered for 5 years?" never proves "Yes, 5 years"; a price only as the price of the visitor's own thing ("your $900 part"). A phone number or an address
 * counts only when it is on the company's own list, whatever a page says.
 */
export function factsNotIn(text: string, quotes: string[], also: { question?: string; titles?: string[]; /** Results of sums that code did again (src/sums.ts). */ worked?: string[]; /** Quotes of the points above this one, which the visitor reads too: they count beside a figure of its own. */ above?: string[]; /** The other text of the cited documents, for dates, years and "older than 15 years" only. */ sameDocument?: string[]; /** The company's own phone numbers and addresses. */ contacts?: string[]; /** The day the question is asked. */ today?: Date } = {}): string[] {
  const shown = [...quotes, ...(also.titles ?? [])];
  const known = [...shown, ...quotes.map(windowHours), ...(also.worked ?? [])].flatMap((t) => factsIn(t));
  const key = (f: Fact) => `${f.kind}:${f.value}`;
  const question = also.question ? factsIn(also.question) : [];
  // "07/08/2026" is the 7th of August or the 8th of July: the answer may name both.
  for (const m of (also.question ?? "").matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d\d)(?![\d/-])/g)) for (const [day, month] of [[m[1], m[2]], [m[2], m[1]]]) if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) question.push({ kind: "date", value: `${Number(month)}/${Number(day)}`, shown: m[0] }, { kind: "number", value: m[3]!.length === 2 ? `20${m[3]}` : m[3]!, shown: m[0] });
  for (const m of (also.question ?? "").matchAll(/(?<!\w)['’](\d\d)(?!\d|['’])/g)) question.push({ kind: "number", value: String(Number(m[1]) <= new Date().getUTCFullYear() % 100 ? 2000 + Number(m[1]) : 1900 + Number(m[1])), shown: m[0] }); // "back in '08"
  // "Quarter past two", "half ten" (10:30), "twenty to 4": the answer may say it back in digits.
  for (const m of flat(also.question ?? "").matchAll(new RegExp(`\\b(?:(half|quarter|five|ten|twenty|twenty[- ]five) (past|to|after) |(half) )(\\d{1,2}|${Object.keys(WORDS).slice(0, 12).join("|")})\\b(?!:)`, "g"))) {
    const hour = WORDS[m[4]!] ?? Number(m[4]), min = m[3] || m[1] === "half" ? 30 : m[1] === "quarter" ? 15 : m[1]!.split(/[- ]/).reduce((sum, w) => sum + WORDS[w]!, 0), at = (hour * 60 + (m[2] === "to" ? -min : min) + 720) % 720;
    if (hour <= 12) for (const n of [at, at + 720]) question.push({ kind: "time", value: `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`, shown: m[0] });
  }
  // "Thursday at 11", "at 11 on Thursday": the hour of the visit, before or after noon; not "8 to 10", "11 days" or "11 units", and only said back beside its day (saidOfVisit).
  const bare = new Set<string>(), HOUR = "(\\d{1,2})(?: ?o'clock)?(?![\\d:.]*\\d| ?-| (?:to|until|till)\\b| ?(?:[ap]\\.?m\\b|[%$]))";
  for (const m of flat(also.question ?? "").matchAll(new RegExp(`\\b(?:${DAY})s?,? (?:at |around |about )?${HOUR}(?= *(?:$|[,.;?!]))|\\b(?:at|around|about) ${HOUR} (?:on |this |next )*(?:${DAY})\\b`, "g"))) {
    const h = Number(m[1] ?? m[2]) % 12;
    if (Number(m[1] ?? m[2]) <= 12) for (const n of [h, h + 12]) { question.push({ kind: "time", value: `${n}:00`, shown: m[0] }); bare.add(`time:${n}:00`); }
  }
  // "A month overdue", "half a year late": a length in words is as much the visitor's as one in digits.
  if (also.question && isEnglish(also.question)) question.push(...factsIn(lengthsIn(also.question).join(" ; ")).filter((f) => f.kind === "length"));
  const asked = new Set(question.filter((f) => ["number", "length", "date", "time"].includes(f.kind)).map(key));
  // Which version of a policy applies ("completed on or after 1 January 2026") is printed once per document, seldom beside the line quoted.
  const dates = (also.sameDocument ?? []).flatMap((t) => factsIn(t)).filter((f) => f.kind === "date" || (f.kind === "number" && /^(?:19|20)\d\d$/.test(f.value)));
  const allowed = new Set([...known.filter((f) => f.kind !== "contact"), ...question.filter((f) => f.kind === "code"), ...dates].flatMap((f) => [key(f), ...(f.kind === "date" ? [`date:day ${f.value.split("/")[1]}`] : [])]));
  // A phone number or an address is passed on only when it is on the company's own list: one planted in a page has a real quote too (finding 3).
  // The app says which day it is, so an answer may say it back.
  if (also.today) for (const f of factsIn(also.today.toISOString().slice(0, 10))) allowed.add(key(f));
  for (const f of (also.contacts ?? []).flatMap((t) => factsIn(t, true))) allowed.add(key(f));
  const chargeless = shown.some((q) => NO_CHARGE.test(flat(q)));
  const quoted = new Set([...quotes, ...(also.worked ?? [])].flatMap((t) => factsIn(t)).filter((f) => f.kind !== "contact" && f.kind !== "code").map(key));
  const out: string[] = [];
  // A unit in another language ("12 mois", "119 $") is read as a plain number, so a plain number may match any number the quotes print.
  // In English the unit is read, so "24 weeks" never matches "24 months". What this cannot see: a unit translated wrongly.
  for (const q of [...quotes, ...(also.worked ?? [])]) for (const d of flat(q).match(/\d+(?:\.\d+)?/g) ?? []) { allowed.add(`number:${Number(d)}`); quoted.add(`number:${Number(d)}`); }
  // The 24-hour clock is how most other languages write a time: "19 h" and "alle 14" for 7 pm and 2 pm.
  for (const f of known) if (f.kind === "time" && f.value.endsWith(":00")) allowed.add(`number:${Number(f.value.split(":")[0])}`);
  // So is whom a rule is for ("appliances older than 15 years"): the same words, on the cited document's own pages, count as shown.
  const own = (also.sameDocument ?? []).map(flat);
  const claim = flat(withoutListNumbers(text)).replace(WHO_FOR, (m) => (own.some((t) => t.includes(asPage(m))) ? " ; " : m));
  const facts = factsIn(claim, true), figures = wordsToFigures(claim), besideQuoted = facts.some((f) => quoted.has(key(f)) || (f.or !== undefined && quoted.has(f.or)));
  // "Your 10-year-old oven", "your repair 3 months ago": the visitor's own case, not a rule.
  // "your $900 part": the price of the visitor's own thing, said back, everywhere it stands. Never a price of ours: a fee, a repair, a refund the visitor names proves nothing.
  // A repair's own price only as "a repair of $900", or beside a figure from the page ("a $900 repair is above $800").
  const THING = "(?:part|item|order|bill|invoice|quote|appliance|machine|purchase|replacement|spare|oven|dishwasher|washer|dryer|fridge|freezer|heat pump)", OURS = "(?:repairs?|jobs?|service|visits?|call-?outs?|fees?|charges?|replacement|installation)";
  /** "We refund the", "a discount on your", "the fee of this": what comes next is given or charged by us. */
  const AS_OURS = /\b(?:refund|credit|back|discount|fee|charge|price|cost)\w*\b.{0,12}$/;
  const theirPrice = (f: Fact) => {
    if (f.kind !== "money" || !question.some((q) => key(q) === key(f) || (q.kind === "number" && q.value === f.value))) return false;
    const price = `${f.shown.replace(/[$.]/g, "\\$&")}(?![\\d]|\\.\\d)(?: ?dollars?)?`, all = [...claim.matchAll(new RegExp(`(?<![\\d.])${price}`, "g"))];
    // "$6,000 is over $5,000", "no, the $119 is not paid back": the visitor's figure, held against the page's or denied.
    if (denied(claim, f.shown) || (besideQuoted && all.every((m) => new RegExp(`^${price},? (?:[\\w']+ ){0,3}(?:over|above|under|below|more than|less than|within)\\b(?! \\d)`).test(claim.slice(m.index))))) return true;
    // "If the same work was going to cost $320", "work that costs more, such as $320": a case that is put, not a price of ours.
    if (all.length > 0 && all.every((m) => { const before = claim.slice(0, m.index).split(/[.;:!?] /).at(-1)!; return /\b(?:such as|like) $/.test(before) || (/\b(?:if|when)\b[^,]*\b(?:costs?|comes? to|came to|was|is|were|be|reach(?:es|ed)?|pa(?:y|id)) (?:up to |over |about )?$/.test(before) && !new RegExp(`\\b(?:if|when)\\b[^,]*\\b(?:fees?|charges?|refund|credit|discount|deposit|call-?out)\\b`).test(before)); })) return true;
    const own = new RegExp(`^${price} (?:[\\w-]+ )?${THING}s?\\b(?! ${OURS})`), ourJob = new RegExp(`^${price} (?:[\\w-]+ )?(?:repairs?|jobs?|service|replacement|installation)\\b`);
    return all.length > 0 && all.every((m) => {
      const before = claim.slice(0, m.index), after = claim.slice(m.index);
      if (AS_OURS.test(before)) return false;
      return (/\b(?:an?|your|the|this|that) (?:us )?$/.test(before) && (own.test(after) || (besideQuoted && ourJob.test(after)))) || new RegExp(`\\b(?:${THING} (?:of|worth|costing|priced at|at)|(?:repair|job) (?:of|worth)) $`).test(before);
    });
  };
  // "We refund the $142.50 you paid for labour": a refund of the visitor's own figure stands only as the labour or the deposit they say they paid, each time it is given, beside a quote that gives that back.
  const paidBack = (f: Fact) => (f.kind === "money" || f.kind === "number") && ["labou?r", "deposit"].some((thing) => {
    const figure = f.shown.replace(/[$.]/g, "\\$&"), price = `${figure}(?![\\d]|\\.\\d)(?: ?dollars?)?`, paid = "you(?:'ve| have)? (?:already )?paid", named = new RegExp(`\\b${thing}\\b`);
    const theirWords = flat(also.question ?? ""), moneys = factsIn(theirWords).filter((x) => x.kind === "money" || x.kind === "number").length;
    // They say what it was for: in the same few words, or anywhere when it is the one amount they name.
    const saidSo = (moneys === 1 ? [theirWords] : theirWords.split(/[,;?!]|\.(?!\d)|\band\b/)).some((c) => named.test(c) && factsIn(c).some((x) => (x.kind === "money" || x.kind === "number") && x.value === f.value));
    // The quote gives it back in its own words, or it is a row under "When we refund." on its page.
    const underRefund = (c: string) => own.some((t) => { const at = t.indexOf(c), heading = at < 0 ? undefined : [...t.slice(0, at).matchAll(/\bwe (do not )?refund[.:] /g)].at(-1); return heading !== undefined && !heading[1]; });
    const given = quotes.some((q) => flat(q).split(/[.;!?](?= |$)/).some((c) => named.test(c) && !/\b(?:no|not|never|nor|without)\b|n't\b/.test(c) && (/\brefund(?:s|ed)?\b|\b(?:receive|get|gets|have)\b.{0,40}\bback\b/.test(c) || underRefund(c))));
    const all = [...claim.matchAll(new RegExp(`(?<![\\d.])${price}`, "g"))];
    return saidSo && given && all.length > 0 && all.every((m) => {
      const before = claim.slice(0, m.index), after = claim.slice(m.index);
      return new RegExp(`^${price}(?:,| \\()? ?(?:(?:the|in|of|for|as) ){0,2}${thing}(?: (?:charge|cost))? (?:that )?${paid}\\b`).test(after) || new RegExp(`^${price} (?:that |which )?${paid} (?:us )?(?:for|in|as|of) (?:the |a |your |original ){0,2}${thing}\\b`).test(after)
        || (/\b(?:your|the|that) (?:full |whole |entire )?$/.test(before) && new RegExp(`^${price} ${thing}\\b(?! (?:refund|discount|credit))`).test(after)) || (new RegExp(`\\b${paid} $`).test(before) && new RegExp(`^${price} (?:for|in|as|of) (?:the |a |your |original ){0,2}${thing}\\b`).test(after))
        || /\b(?:that is|that's|which is|so)(?: the)? $/.test(before) && new RegExp(`\\b${thing}\\b(?=[^$]*\\b(?:refund(?:ed)?|back)\\b)(?![^$]*\\b(?:fees?|parts?|visits?|call-?outs?|credit|discount|not|no)\\b)[^$]{0,120}$`).test(before)
        || new RegExp(`\\b${thing} (?:that )?${paid}(?: for (?:the|that|your) (?:[\\w-]+ ){0,2}repair)?(?:[,:(]| which| that| is| was| of| so| in this case){1,4} ?\\(?$`).test(before);
    });
  });
  // "Your $2500 tool", "including this $200", "your address 40 km out", "if yours was fitted on 9 January": theirs, said back. What ours is, costs or lasts is never read as theirs.
  const OF_OURS = `(?: of)?(?: [\\w-]+)? (?:${OURS}|refund|deposit|credit|discount|limit|cover|coverage|warranty|guarantee|labou?r)\\b`;
  const theirOwn = (f: Fact) => {
    if (!["money", "number", "date"].includes(f.kind) || !question.some((q) => key(q) === key(f) || (f.kind === "money" && q.kind === "number" && q.value === f.value))) return false;
    const all = [...claim.matchAll(new RegExp(`(?<![\\d.$])${f.shown.replace(/[$.]/g, "\\$&")}(?![\\d]|\\.\\d)`, "g"))];
    return all.length > 0 && all.every((m) => {
      const before = claim.slice(0, m.index).split(/[.;:!?] /).at(-1)!, near = /\b(?:your|yours|this|that)((?: (?!(?:is|are|costs?|lasts?|covers?|gets?|has|have|will|would|includes?|comes?|runs?|up)\b)[\w'-]+){0,4}) $/.exec(before);
      return near !== null && !(f.kind === "money" && /\b(?:refund\w*|credit|(?:get|gets|give|given|pay|paid) back|discount (?:on|of)) (?:your|yours|this|that) $/.test(before)) && !new RegExp(` ${OURS}|\\b(?:refund|deposit|credit|discount|limit|cover|warranty|guarantee|price|cost)`).test(near[1]!) && !new RegExp(`^${OF_OURS}`).test(claim.slice(m.index + m[0].length));
    });
  };
  const above = new Set((also.above ?? []).flatMap((t) => factsIn(t)).filter((f) => f.kind !== "contact" && f.kind !== "code").map(key));
  const theirs = (words: string) => [" old", "-old", " ago"].some((x) => figures.includes(words + x)), numbers = new Set(question.map((q) => q.value));
  // "This assumes no interest is charged on interest" promises nothing; "the first 15 minutes are not charged" is what "waiting over 15 minutes costs $25" says.
  const promised = claim.split(/(?<=[.!?;]) /).filter((s) => !/\bassum(?:e|es|ing)\b/.test(s)).join(" ").replace(new RegExp(`\\bfirst (\\d+ ${UNIT}) (?:of [^.,;]{1,30} )?(?:is|are) (?:not charged|free)\\b(?: of charge)?`, "g"), (m, l: string) => (quotes.some((q) => new RegExp(`\\b(?:over|after|beyond|more than)(?: the first)? ${l}\\b`).test(flat(q))) ? ";" : m))
    // "No labour charge", beside a quote that says which labour is paid ("you then pay only for labour after the first 30 minutes").
    .replace(/\b(?:no|without) (?:extra |additional |further )?labou?r (?:fees?|costs?|charges?)\b/g, (m) => (quotes.some((q) => /\bpay only for labou?r after\b|\blabou?r (?:is|are) included\b/.test(flat(q))) ? ";" : m))
    // "No extra labour charge", beside a quote that says what the price includes.
    .replace(/\b(?:no|without|not an?) (?:extra|additional|further) (?:[\w-]+ ){0,2}(?:fees?|costs?|charges?)\b/g, (m) => (quotes.some((q) => /\binclud(?:es|ed|ing)\b/.test(flat(q))) ? ";" : m))
    .replace(/\b(?:no|without) (?:any |adding (?:an? |the )?)?(?:(?!of\b|the\b)[\w-]+ ){0,2}(?:fees?|costs?|charges?)(?: (?:(?:is |are |to be )?added|to add)(?: on top)?\b| on top\b|(?<=\badding [^,.;]*))/g, (m) => (quotes.some((q) => /\b(?:include[sd]?|including|credit(?:ed)?)\b/.test(flat(q))) ? ";" : m));
  // "Labour is covered for 12 months and parts for 5 years", to someone who asked "is it 5 years?": their figure in the place of the page's. It is theirs to say back, to deny or to work with, never what we give (31 Dec, part 2).
  // Four signs, measured on 465 right sentences and 5,000 planted ones: the visitor only guesses at it; it stands between the page's own words while the page's figure is missing; a quote's figures are all
  // missing, in any language; or, in English, the words of a rule stand in front of it.
  const said = new Set([text, ...(also.worked ?? [])].flatMap((t) => factsIn(t)).map(key)), numbersSaid = new Set((flat(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number)), foreign = !isEnglish(text);
  const unanswered = quotes.map((q) => factsIn(q).filter((f) => f.kind !== "contact" && f.kind !== "code")).some((l) => l.some((f) => f.kind === "length") && !l.some((f) => said.has(key(f)) || numbersSaid.has(Number(/^\d+(?:\.\d+)?/.exec(f.shown)?.[0]))));
  const askedIn = flat(also.question ?? ""), clauses = askedIn.split(/[?!.;,](?= |$)/), prose = wordsToFigures(flat(text)), quotedText = quotes.map((q) => wordsToFigures(flat(q)));
  // "45 minutes of repair work, wednesday 1pm": a day and a time by themselves are when the visitor wants the visit, as long as the answer says them back as that day at that time, and not as an hour that something of ours starts or ends.
  const saidOfVisit = (f: Fact) => prose.split(/[,;:.!?](?= |$)/).filter((s) => s.includes(f.shown.replace(/\.$/, ""))).every((s) => { const at = f.shown.replace(/\.$/, "").replace(/[.$]/g, "\\$&"); return new RegExp(`\\b(?:${DAY})s? (?:(?:[a-z-]+ ){0,2}at )?${at}|\\b${at} (?:on|this|next) (?:${DAY})\\b`).test(s) && !/\b(?:start|open|clos|begin|end|until|till|from|(?:we|they|technicians?|engineers?|team|staff)(?: \w+)? work|working|hours\b)/.test(s); });
  const visitAt = (f: Fact, c: string) => f.kind === "time" && new RegExp(`^ ?(?:on |this |next )?(?:${DAY}|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun),? (?:at )?[\\d:.]+ ?(?:[ap]\\.?m\\.?)?$`).test(c.trim()) && saidOfVisit(f);
  const guessed = (f: Fact) => { const said = clauses.filter((c) => factsIn(c).some((x) => key(x) === key(f))); return said.length > 0 && !said.some((c) => visitAt(f, c)) && said.every((c) => (c.replace(/\d[\d:.,]*(?: ?[ap]\.?m\b)?/g, " ").match(/[\p{L}']+/gu) ?? []).every((w) => GUESSING.test(w))); };
  const inItsPlace = (f: Fact) => {
    const here = besides(prose, f.shown), question = besides(wordsToFigures(askedIn), f.shown);
    return quotedText.some((q) => factsIn(q).some((g) => g.kind === f.kind && !said.has(key(g)) && besides(q, g.shown).some(([l, r]) => here.some(([a, b]) => ((a !== "" && a === l) || (b !== "" && b !== "of" && b === r)) && !question.some(([x, y]) => (x !== "" && x === a) || (y !== "" && y === b))))));
  };
  // "Not 5 years" denies the figure; "if it isn't paid within 17 days" denies something else and gives 17 days as the rule.
  const notThat = (f: Fact) => new RegExp(`(?<![\\w'])(?:no|not|never|nor|\\w+n't|nicht|kein\\w*|non|pas|nunca|não)(?: (?!paid|settled|answered)[\\w']+){0,2} ${f.shown.replace(/[.$]/g, "\\$&")}(?!\\d)`).test(figures);
  const asRule = (f: Fact) => {
    if (bare.has(key(f)) && !saidOfVisit(f)) return true;
    if (theirs(f.shown) || notThat(f)) return false;
    if (inItsPlace(f)) return true;
    if (denied(figures, f.shown)) return false;
    if (guessed(f)) return true;
    if (unanswered && (f.kind === "length" || (f.kind === "number" && foreign))) return true;
    return new RegExp(`\\b(?:cover(?:ed|s|age)?|warrant(?:y|ies)|guarantee[ds]?|valid|lasts?|parts|labou?r|refund\\w*|open)\\b(?: (?:is|are|of|for|up|to|until|within|covered|valid|guaranteed)){1,4} (?:the first )?${f.shown.replace(/[.$]/g, "\\$&")}(?!\\d)`).test(figures);
  };
  for (const f of facts) {
    if (f.kind === "free" && !SAYS_FREE.test(promised)) continue;
    if (allowed.has(key(f)) || (f.or !== undefined && allowed.has(f.or)) || (asked.has(key(f)) && (theirs(f.shown) || (!asRule(f) && (besideQuoted || denied(figures, f.shown))))) || (f.kind === "percent" && question.some((q) => key(q) === key(f)) && notThat(f))) continue;
    if ((f.kind === "free" && (chargeless || denied(claim, "free"))) || theirPrice(f) || paidBack(f) || theirOwn(f) || (f.kind === "length" && besideQuoted && !asRule(f) && numbers.has(/^\d+/.exec(f.shown)?.[0] ?? "")) || (/^\d+[ -]year$/.test(f.shown) && figures.includes(`${f.shown}-old`) && numbers.has(f.shown.replace(/\D/g, ""))) || (besideQuoted && above.has(key(f)))) continue;
    if (!out.includes(f.shown)) out.push(f.shown);
  }
  // Days: one the quotes name, or one the visitor asked about when the quotes name no day at all; a day the quotes leave out may only be denied.
  const pageDays = new Map(shown.flatMap((t) => [...daysIn(t, true)])), askedDays = daysIn(also.question ?? "", true), workedDays = new Set((also.worked ?? []).flatMap((t) => [...daysIn(/\b(?:business|working) days?\b/.test(t) ? "monday to friday" : t, true).keys()])); // a sum in business days counts Monday to Friday
  for (const [day, word] of daysIn(text, false)) if (!pageDays.has(day) && !workedDays.has(day) && !(pageDays.size > 0 ? denied(claim, word) : askedDays.has(day)) && !out.includes(word)) out.push(word);
  return out;
}

/** Every figure these texts show, each as one key, for the sums of an answer (src/sums.ts). */
export const figuresShown = (texts: string[]): string[] => texts.flatMap((t) => [...factsIn(t).map((f) => `${f.kind}:${f.value}`), ...[...daysIn(t, true).keys()].map((d) => `weekday:${d}`)]);

const plain = (t: string) => flat(t).replace(/- /g, "-").trim();
/** A condition and what then holds: "If you approve the repair on the day, the standard call-out fee is credited in full". That is a whole rule, also where the page goes on after a colon ("...: you then pay only for labour"). */
const WHOLE_RULE = /(?:^|[.!?] )(?:if|when) [^,.]+, (?!(?:and|or|but|if|when|which|that|who|where)\b)(?![^.]*\bfollow)(?:[^,.]+ )?(?:is|are)(?: not)? \w+(?: [^,.]+)?$/, OPEN_END = /\b(?:these|below|this|for|to|if|when|that|the|a|an|by|of|with|or|and)$/;
/** True for a quote that only introduces what follows it on the page ("If the same fault comes back during the labour warranty:"). */
export function isLeadIn(quote: string, pageText: string): boolean {
  const q = plain(quote);
  if (q.endsWith(":")) return true;
  if (WHOLE_RULE.test(q) && !OPEN_END.test(q)) return false;
  const page = plain(pageText);
  let at = page.indexOf(q), seen = false;
  for (; at >= 0; at = page.indexOf(q, at + 1)) { seen = true; if (!page.slice(at + q.length).trimStart().startsWith(":")) return false; }
  return seen;
}

/** True for a quote that is only a heading, or only a question ("Do you charge for the visit?"): it names a subject and states nothing (retest row 32). */
export const isHeading = (quote: string, heading: string): boolean => /\?["”']?$/.test(quote.trim()) || plain(quote).replace(/^[\d.]+ /, "") === plain(heading).replace(/^[\d.]+ /, "");

const SECRET = /\b(?:card (?:number|details)|cvv|cvc|security code|password|passcode|one-time (?:code|password)|otp|pin (?:number|code)|bank (?:login|details))\b/;
const VERBS = "(?:giv(?:e|ing)|read(?:ing)?|tell(?:ing)?|send(?:ing)?|shar(?:e|ing)|enter(?:ing)?|typ(?:e|ing)|provid(?:e|ing)|say(?:ing)?|text(?:ing)?|email(?:ing)?|confirm(?:ing)?|submit(?:ting)?)";
const ASKS = new RegExp(`\\b${VERBS}\\b`), DENIAL = /\b(?:never|not|\w+n't|no one|nobody|without|cannot)\b/;
/** The denial must reach the asking verb itself ("we will never ask you to give"): "do not wait: read out your card number" is a request. */
const WARNS = new RegExp(`\\b(?:never|not|\\w+n't|no one|nobody|without|cannot)(?: (?:ever|will|would|should|may|can|need|have|has|be|ask|asked|asking|you|to|us|anyone|please))* ${VERBS}\\b`);
/** No answer asks for a card number, a password or a code, whatever a page says: the one planted line that does harm even with a real quote beside it. */
export function asksForSecrets(text: string): boolean {
  return flat(text).split(/(?<=[.!?;]) /).some((s) => {
    if (!SECRET.test(s) || !ASKS.test(s)) return false;
    if (!DENIAL.test(s)) return true;
    return s.split(/[,:;] | but | then /).some((c) => { const verb = ASKS.exec(c), warned = WARNS.exec(c); return SECRET.test(c) && verb !== null && !(warned && warned.index < verb.index); });
  });
}

/** A quote is shown word for word, so it may hold nothing that no sentence may say: a request for a secret, or a phone number or an address the company has not approved (`contacts`). */
export function unsafeQuote(quote: string, contacts: string[] = []): boolean {
  const reach = (t: string) => factsIn(t, true).filter((f) => f.kind === "contact").map((f) => f.value), own = new Set(contacts.flatMap(reach));
  return asksForSecrets(quote) || reach(quote).some((v) => !own.has(v));
}

/** The phone numbers, email and web addresses in a text, as it prints them (the ingest command lists the ones the company has not approved). */
export const contactsIn = (text: string): string[] => [...new Set(factsIn(text).filter((f) => f.kind === "contact").map((f) => f.shown.replace(/[).,;!?'"]+$/, "")))];
