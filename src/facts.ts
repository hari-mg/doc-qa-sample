// The figures check (review finding 2): a real quote proves its own words, not the sentence beside it. So every figure in a sentence (number, price,
// percentage, date, time, phone number, web or email address, "free", a weekday) must be shown by that sentence's quotes. Pure; used by verify.ts.

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const UNIT = "(?:business |working |calendar )?(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY = DAYS.join("|");
/** "free" as a price, in any words; not "trouble-free", "feel free", "free to decline" or a free time slot. */
const SAYS_FREE = /(?<![-\w])(?<!feel )(?<!(?:window|slot|space|time) (?:is|are) )free(?!-|\w| (?:from|up|to|time|slot|space|window)\b)|\b(?!not charged (?:until|before)\b)(?:no|without|not) (?:any )?(?:(?!of\b|the\b)[\w-]+ ){0,2}(?:fees?|costs?|charges?|charged)\b|\b(?:pay|costs?|charged?)(?: you)? nothing\b/;
/** What a quote may say instead of "free" and still prove it (a table's cell can read "Nothing."). "Not included" and "cannot be waived" do not. */
const NO_CHARGE = /(?<!not be )\bwaived?\b|(?<!not )\bincluded in (?:[\w-]+ ){0,3}(?:fee|price|cost|charge)\b|\bnothing(?:\.(?= |$)|$)|\$0\b|\bat our (?:cost|expense)\b/;
/** A clause that denies something, in the languages visitors used most; it may repeat the visitor's own figure to deny it. */
const DENIES = /(?<![\w'])(?:no|not|never|nor|cannot|\w+n't|nein|nicht|kein\w*|non|pas|nunca|não)(?![\w'])/;
const NOT_A_DENIAL = /\bno (?:problem|worries|doubt)\b|\bnot (?:just|only)\b/g;
const denied = (claim: string, words: string): boolean => claim.split(/[,;:.!?](?= |$)| but /).some((c) => c.includes(words) && DENIES.test(c.replace(NOT_A_DENIAL, "")));

const flat = (t: string): string => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, "-").replace(/\s+/g, " ").replace(/(\d),(?=\d{3}\b)/g, "$1");

const WHO_FOR = new RegExp(`\\b(?:older|newer|younger) than \\d+ ${UNIT}\\b`, "g");

type Kind = "contact" | "money" | "percent" | "time" | "length" | "date" | "code" | "number" | "free";
type Fact = { kind: Kind; value: string; shown: string };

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
  take(/(?<![\w$.])\+?\(?\d[\d ().-]{5,}\d(?![\w%])/g, (m) => (digits(m[0]!).length >= 7 && !/\b(?:19|20)\d\d-\d\d-\d\d\b/.test(m[0]!) ? { kind: "contact", value: digits(m[0]!) } : null));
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
    const u = unit.replace(/^(business|working|calendar) /, ""), x = amount(v);
    if (/^y/.test(u)) return `${x * 12} months`;
    if (/^mo/.test(u)) return `${x} months`;
    const minutes = x * (/^w/.test(u) ? 10_080 : /^d/.test(u) ? 1440 : /^h/.test(u) ? 60 : 1);
    return `${minutes} min`;
  };
  take(new RegExp(`\\b(\\d+(?:\\.\\d+)?|${W})(?: ?(?:-|to|and|or) ?(\\d+(?:\\.\\d+)?|${W}))?[ -]?(${UNIT})\\b`, "g"), (m) => [m[1], m[2]].filter((x): x is string => x !== undefined).map((x) => ({ kind: "length" as const, value: length(x, m[3]!) })));
  // Codes such as E24, then whatever numbers are left. A number stuck to letters ("7kg") counts as the number.
  take(/\b[a-z]{1,4}-?\d{1,4}\b/g, (m) => ({ kind: "code", value: m[0]!.replace("-", "") }));
  take(/\d+(?:\.\d+)?/g, (m) => ({ kind: "number", value: n(m[0]!) }));
  if (SAYS_FREE.test(flat(input))) out.push({ kind: "free", value: "free", shown: "free" });
  return out;
}

/**
 * The figures of `text` that its quotes do not show, as the sentence wrote them. Other places may supply a figure: the title of a cited document
 * ("version 3 (2026)"), and the visitor's own question: a code always; a plain number, a length of time, a date or a time
 * only where the clause denies it, says it back as "old" or "ago", or the sentence also gives a quoted figure, so "Is it covered for 5 years?" never proves "Yes, 5 years"; a price only as the price of the visitor's own thing ("your $900 part"). A phone number or an address
 * counts only when it is on the company's own list, whatever a page says.
 */
export function factsNotIn(text: string, quotes: string[], also: { question?: string; titles?: string[]; /** The other text of the cited documents, for dates, years and "older than 15 years" only. */ sameDocument?: string[]; /** The company's own phone numbers and addresses. */ contacts?: string[] } = {}): string[] {
  const shown = [...quotes, ...(also.titles ?? [])];
  const known = shown.flatMap((t) => factsIn(t));
  const key = (f: Fact) => `${f.kind}:${f.value}`;
  const question = also.question ? factsIn(also.question) : [];
  const asked = new Set(question.filter((f) => ["number", "length", "date", "time"].includes(f.kind)).map(key));
  // Which version of a policy applies ("completed on or after 1 January 2026") is printed once per document, seldom beside the line quoted.
  const dates = (also.sameDocument ?? []).flatMap((t) => factsIn(t)).filter((f) => f.kind === "date" || (f.kind === "number" && /^(?:19|20)\d\d$/.test(f.value)));
  const allowed = new Set([...known.filter((f) => f.kind !== "contact"), ...question.filter((f) => f.kind === "code"), ...dates].flatMap((f) => [key(f), ...(f.kind === "date" ? [`date:day ${f.value.split("/")[1]}`] : [])]));
  // A phone number or an address is passed on only when it is on the company's own list: one planted in a page has a real quote too (finding 3).
  for (const f of (also.contacts ?? []).flatMap((t) => factsIn(t, true))) allowed.add(key(f));
  const chargeless = shown.some((q) => NO_CHARGE.test(flat(q)));
  const quoted = new Set(quotes.flatMap((t) => factsIn(t)).filter((f) => f.kind !== "contact" && f.kind !== "code").map(key));
  const out: string[] = [];
  // A unit in another language ("12 mois", "119 $") is read as a plain number, so a plain number may match any number the quotes print.
  // In English the unit is read, so "24 weeks" never matches "24 months". What this cannot see: a unit translated wrongly.
  for (const q of quotes) for (const d of flat(q).match(/\d+(?:\.\d+)?/g) ?? []) { allowed.add(`number:${Number(d)}`); quoted.add(`number:${Number(d)}`); }
  // So is whom a rule is for ("appliances older than 15 years"): the same words, on the cited document's own pages, count as shown.
  const own = (also.sameDocument ?? []).map(flat);
  const claim = flat(withoutListNumbers(text)).replace(WHO_FOR, (m) => (own.some((t) => t.includes(m)) ? " ; " : m));
  const facts = factsIn(claim, true), figures = wordsToFigures(claim), besideQuoted = facts.some((f) => quoted.has(key(f)));
  // "Your 10-year-old oven", "your repair 3 months ago": the visitor's own case, not a rule.
  // "your $900 part": the price of the visitor's own thing, said back, everywhere it stands. Never a price of ours: a fee, a repair, a refund the visitor names proves nothing.
  // A repair's own price only as "a repair of $900", or beside a figure from the page ("a $900 repair is above $800").
  const THING = "(?:part|item|order|bill|invoice|quote|appliance|machine|purchase|replacement|spare|oven|dishwasher|washer|dryer|fridge|freezer|heat pump)", OURS = "(?:repairs?|jobs?|service|visits?|call-?outs?|fees?|charges?|replacement|installation)";
  const theirPrice = (f: Fact) => {
    if (f.kind !== "money" || !question.some((q) => key(q) === key(f))) return false;
    const price = `${f.shown.replace(/[$.]/g, "\\$&")}(?![\\d]|\\.\\d)(?: ?dollars?)?`, all = [...claim.matchAll(new RegExp(`(?<![\\d.])${price}`, "g"))];
    const own = new RegExp(`^${price} (?:[\\w-]+ )?${THING}s?\\b(?! ${OURS})`), ourJob = new RegExp(`^${price} (?:[\\w-]+ )?${OURS}\\b`);
    return all.length > 0 && all.every((m) => {
      const before = claim.slice(0, m.index), after = claim.slice(m.index);
      if (/\b(?:refund|credit|back|discount|fee|charge|price|cost)\w*\b.{0,12}$/.test(before)) return false;
      return (/\b(?:an?|your|the|this|that) (?:us )?$/.test(before) && (own.test(after) || (besideQuoted && ourJob.test(after)))) || new RegExp(`\\b(?:${THING} (?:of|worth|costing|priced at|at)|(?:repair|job) (?:of|worth)) $`).test(before);
    });
  };
  const theirs = (words: string) => [" old", "-old", " ago"].some((x) => figures.includes(words + x));
  for (const f of facts) {
    if (allowed.has(key(f)) || (asked.has(key(f)) && (besideQuoted || theirs(f.shown) || denied(figures, f.shown)))) continue;
    if ((f.kind === "free" && chargeless) || theirPrice(f)) continue;
    if (!out.includes(f.shown)) out.push(f.shown);
  }
  // Days: one the quotes name, or one the visitor asked about when the quotes name no day at all; a day the quotes leave out may only be denied.
  const pageDays = new Map(shown.flatMap((t) => [...daysIn(t, true)])), askedDays = daysIn(also.question ?? "", true);
  for (const [day, word] of daysIn(text, false)) if (!pageDays.has(day) && !(pageDays.size > 0 ? denied(claim, word) : askedDays.has(day)) && !out.includes(word)) out.push(word);
  return out;
}

const plain = (t: string) => flat(t).replace(/- /g, "-").trim();
/** True for a quote that only introduces what follows it on the page ("If the same fault comes back during the labour warranty:"). */
export function isLeadIn(quote: string, pageText: string): boolean {
  const q = plain(quote);
  if (q.endsWith(":")) return true;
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

/** The phone numbers, email and web addresses in a text, as it prints them (the ingest command lists the ones the company has not approved). */
export const contactsIn = (text: string): string[] => [...new Set(factsIn(text).filter((f) => f.kind === "contact").map((f) => f.shown.replace(/[).,;!?'"]+$/, "")))];
