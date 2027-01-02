// The answer flow: ask, search once more when a fact is missing, check each point as it is written, and ask once more for the points that failed.
// One copy, used by the Worker (src/app.ts) and by the working-model runs on the Mac (harness/claude-code-target.ts), so the scores measure what visitors get.
import { AnswerReader } from "./answer-reader.ts";
import { buildPrompt, parseModelAnswer, readPart, type Prompt, type PromptMore } from "./answer.ts";
import { spotDanger } from "./danger.ts";
import { kindOf } from "./sums.ts";
import { inWords, readFigure, type Kind, type Value } from "./figures.ts";
import { BadOutput } from "./errors.ts";
import { buildCheck, parseCheck, saysWhen } from "./second-check.ts";
import type { Chunk, Left, Lost, ModelAnswer, PageText, VerifiedAnswer, VerifiedCitation, VerifiedPart } from "./types.ts";
import { checkPart, overlap, saidAlready, withSafetyWords } from "./verify.ts";

/** This one call failed and may be tried once more. Any other error ends the question, unless a point is already shown. */
export class CallFailed extends Error { override name = "CallFailed"; /** It ran out of time. */ slow: boolean; constructor(message: string, slow = false) { super(message); this.slow = slow; } }

export type FlowIo = {
  /** One model call. The Worker's own checks its cap first and charges after. `onText` hears the reply while it is written, where the service can do that. */
  call(prompt: Prompt, onText?: (piece: string) => void): Promise<{ text: string }>;
  /** The second search: `have`, then a few more excerpts. */
  more(phrase: string, have: Chunk[]): Promise<Chunk[]>;
  pages(chunks: Chunk[]): Promise<PageText[]>;
  /** A point that passed its checks, at once. It is never changed or taken back. */
  point?(part: VerifiedPart): void;
  /** The answer itself could not be put right: said before the points that waited for it. */
  lost?(what: Lost): void;
  /** The second reader, when it is switched on: a short call that reads each point beside its quote (src/second-check.ts). Points then wait for it. */
  check?(prompt: Prompt): Promise<{ text: string }>;
  /** The model says that an appliance trips the electrics: said before the first point, because its safety line stands above them. */
  trips?(): void;
  /** The first reply named a fact it needs: the documents are searched for it. */
  searching?(): void;
  /** The company's own phone numbers and web addresses; any other is never passed on. */
  contacts?: string[];
  /** The day the question is asked. */
  today?: Date;
  /** An error that must stop the whole flow in every round (a paused evaluation run). */
  stops?(e: unknown): boolean;
};
export type FlowResult = { answer: VerifiedAnswer; chunks: Chunk[]; second?: { query: string; added: string[] }; /** What the one more try after a failed check did. */ retry?: "fixed" | "better" | "no_better" | "failed" };

const LOST: Record<Kind, Lost> = { money: "amount", percent: "figure", number: "figure", time: "length", months: "length", business: "length", date: "date", month: "date", weekday: "date", clock: "date", beside: "date" };
/** From this share of the same words on, a second try is the failed point put right. Measured on the 45 second tries of 31 Dec: 0.67 and more when it was, 0.6 for the same rule in another year. A sum that gives the same kind of result needs less (0.39 was seen for one that was right). */
const SAME_POINT = 0.65, SAME_SUM = 0.35, SAME_RESULT = 0.2;
const MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
/** The numbers of a text, each once, and the month beside one: "3 March 2027" is 3, 2027 and "mar". */
const numbersOf = (t: string): Set<number | string> => new Set([...(t.replace(/(\d),(?=\d{3})/g, "$1").replace(/(\d),(?=\d)/g, "$1.").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? []),
  ...[...t.toLowerCase().matchAll(new RegExp(`\\d(?:st|nd|rd|th)?(?: of)? (${MONTH})[a-z]*|\\b(${MONTH})[a-z]*\\.? \\d`, "g"))].map((m) => m[1] ?? m[2]!)]);
/** Every number, and every month unless the text names none in English. */
const holds = (all: Set<number | string>, some: Set<number | string>) => [...some].every((n) => all.has(n) || (typeof n === "string" && ![...all].some((x) => typeof x === "string")));

const ASKS_COST = /\bcost\b|\bhow much (?:is|are|for|to)\b|\bhow much (?:do|does|did|will|would)\b(?:.{0,40}\b(?:charge|pay)\b| (?:it|that|this|you)\W*$)|\bprice (?:of|for)\b|\bwhat(?: is|['’]?s| are|) (?:the |your )?(?:\w+ ){0,2}(?:prices?|fees?|charges?|costs)\b/i;
/** Only what it costs is asked, and nothing beside it ("Who installs it, and what does it cost?"). */
const asksOnlyCost = (question: string): boolean => ASKS_COST.test(question) && !question.split(/[?!.;,]|\band\b/i).some((part) => /\b(?:who|when|where|which|why|how|what|can|could|do|does|is|are|will)\b/i.test(part) && !/\b(?:how much|pric|cost|charg|fee)/i.test(part));
/** A price, a share, that it is in the price or free, what it depends on, or that the company does not do it: each of them answers "what does it cost?". */
const PRICE_SAID = /[$€£]\s?\d|%|\b(?:free|nothing|never|no|not|covered|includ(?:ed?|es|ing)|depends?|list price)\b|n['’]t\b/i;
/** "I can't give you a price for it" says none of these, nor does what the person must not do ("don't use an extension cord"). */
const NO_ANSWER = /\bI (?:can['’]t|cannot|can not|don['’]t|do not) (?:have|give|find|see)\b|(?:^|[.!;:,]\s*|\band )(?:do not|don['’]t|never)\b/gim;

/** "Can I talk to someone?" in the visitor's own words. */
export const WANTS_PERSON = /\b(talk|speak|chat|connect)\b.*\b(person|human|someone|somebody|agent|staff|representative|manager)\b|\b(real|live) (person|human|agent)\b|\bhuman\b/i;

export async function answerFlow(question: string, first: Chunk[], io: FlowIo): Promise<FlowResult> {
  // Danger is answered before any model (the Worker does the same before its limits, src/app.ts).
  const danger = spotDanger(question);
  if (danger) return { answer: { status: "handoff", reason: danger === "heat_pump" ? "danger" : danger, parts: [], dropped: 0, problems: [] }, chunks: first };

  let chunks = first, pages = io.pages(first), spare = 1, short = false;
  type Failed = { text: string; why: string; /** What it worked out, whether the sum or another word of the point failed. */ what?: Lost; /** The result it says, the last of them, and whether the check refused that very result. */ gives?: string; wrong?: boolean; first: boolean; /** Its quotes that stand on their pages, and the page it was about. */ quotes?: VerifiedCitation[]; about?: Left };
  const shown: VerifiedPart[] = [], failed: Failed[] = [], gave = new Map<VerifiedPart, Lost>();
  /** The point that failed and is the answer itself: the first one, or a figure worked out for this person. */
  let owed: Failed | null = null, again = false;
  let results: Value[] = [], waiting: VerifiedPart[] = [], /** Points that wait for the answer itself: those of the second try, and those of the first reply. */ came: VerifiedPart[] = [], after: VerifiedPart[] = [], asked: Failed[] = [];
  const show = (part: VerifiedPart) => { shown.push(part); io.point?.(part); };
  /** Is this the point that failed, put right? One that was worked out comes back as a sum: of the same kind, or in much the same words. Any other, in much the same words. */
  const isBack = (p: VerifiedPart, f: Failed) => overlap(f.text, p.text) >= (f.what && gave.get(p) === f.what ? SAME_SUM : SAME_POINT) && (!f.what || gave.has(p));
  const resultOf = (p: VerifiedPart) => numbersOf(p.sums?.at(-1)?.split(" = ").at(-1) ?? "");
  /** Whatever its words, a point that was worked out is not back while the visitor does not get its result (2 Jan: "$471" for an emergency stood for the "$282" that was asked for). It is there when the new point
   *  works out the same, or says it in much the same words; or when much the same words hold another result because the check had refused that one. */
  const hasResult = (p: VerifiedPart, f: Failed): boolean => {
    if (f.gives === undefined) return true;
    const had = numbersOf(f.gives), got = resultOf(p);
    return (got.size > 0 && holds(got, had) && holds(had, got)) || (overlap(f.text, p.text) >= SAME_POINT && (f.wrong || holds(numbersOf(p.text), had)));
  };
  /** Or does it say the same thing in other words (31 Dec, the third list: the right answer stood last, under "Main point not confirmed")? The second try is asked only for the points that failed, so what comes
   *  back is measured against the one it is nearest to: it works out the same kind of figure or the very figure that failed, or it still says that point's first sentence, which is where the answer stands. */
  const answers = (p: VerifiedPart, f: Failed): boolean => {
    if (!hasResult(p, f)) return false;
    if (isBack(p, f)) return true;
    const near = overlap(f.text, p.text), result = resultOf(p), first = f.text.split(/(?<=[.!?]) (?=\p{Lu})/u)[0]!;
    if (asked.some((x) => x !== f && overlap(x.text, p.text) > near)) return false;
    if (gave.has(p) && ((gave.get(p) === f.what && near >= SAME_RESULT) || (result.size > 0 && holds(numbersOf(f.text), result)))) return true;
    return first.split(" ").length >= 4 && overlap(first, p.text) >= 0.8 && holds(numbersOf(p.text), numbersOf(first));
  };
  /** The second try gives a total that stands there already: the same result worked out, no figure, condition or "not" that is new, in mostly the same words (2 Jan: "$399.50" as the first point and as the third).
   *  Only there: in a first reply, a later point that names the total again says something new about it (30 such pairs in 9,475 stored answers, none of them a repeat). */
  const totalAgain = (p: VerifiedPart) => again && p.sums !== undefined && all().some((x) => {
    const had = resultOf(x), got = resultOf(p), flag = (r: RegExp, t: string) => r.test(t), IF = /\b(?:if|when|unless|once|until)\b/i, NOT = /\b(?:no|not|never|without)\b|n't\b/i;
    return had.size > 0 && holds(had, got) && holds(got, had) && holds(numbersOf(x.text), numbersOf(p.text)) && (flag(IF, x.text) || !flag(IF, p.text)) && flag(NOT, x.text) === flag(NOT, p.text) && overlap(x.text, p.text) >= SAME_POINT;
  });
  /** Once said, it stays, whatever a later reply says. */
  let breaker = false;
  const trips = (reason: unknown) => { if (reason === "breaker" && !breaker) { breaker = true; io.trips?.(); } };
  const all = () => [...shown, ...waiting, ...came, ...after], showRest = () => { for (const p of [...came.splice(0), ...after.splice(0)]) if (!saidAlready(p, shown)) show(p); };
  /** The first point is the answer itself. When it failed its check, the points after it wait until it is put right, so nobody reads "Parts are extra" before the price. */
  const place = (part: VerifiedPart) => {
    if (owed && again && !answers(part, owed)) { came.push(part); return; }
    if (owed && !again) { if (shown.length === 0) after.push(part); else show(part); return; }
    owed = null; show(part);
  };
  const aboutOf = (part: ModelAnswer["parts"][number], quotes?: VerifiedCitation[]): Left => { const c = quotes?.[0] ?? chunks.find((x) => part.citations.some((q) => q.chunk_id === x.id)); return c ? { doc_id: c.doc_id, page: c.page } : {}; };
  /** Every point is checked by itself: it is shown when it passes, and kept for one more try when it does not. */
  const take = (part: ModelAnswer["parts"][number], at: PageText[]) => {
    if (part.text.trim() === "" && all().length + failed.length > 0) return; // an empty point says nothing, so nothing is lost with it
    const r = checkPart(part, { chunks, pages: at, question, contacts: io.contacts, today: io.today, results, above: all().flatMap((p) => p.citations.map((c) => c.quote)) });
    if ("why" in r) {
      const steps = part.worked_out ?? [], kind = kindOf(steps, io.today ?? new Date()), said = numbersOf(part.text), last = steps.findLast((s) => holds(said, numbersOf(s.gives))), value = last && readFigure(last.gives, io.today ?? new Date());
      const f: Failed = { text: part.text, why: r.why, ...(kind ? { what: LOST[kind] } : {}), ...(value ? { gives: inWords(value), wrong: r.wrong === last } : {}), first: all().length + failed.length === 0, ...(r.quotes ? { quotes: r.quotes } : {}), about: aboutOf(part, r.quotes) };
      failed.push(f);
      if (!owed && (f.first || (f.what && !all().some((p) => gave.get(p) === f.what)))) owed = f;
    } else if (!saidAlready(r.part, all()) && !totalAgain(r.part)) {
      const last = r.part.sums ? r.results.at(-1) : undefined;
      if (last) gave.set(r.part, LOST[last.kind]);
      results = r.results; if (io.check) waiting.push(r.part); else place(r.part);
    }
  };
  /** Its "no" is an opinion: when it cannot be had, what the code proved stands. */
  const secondReader = async (at: PageText[]) => {
    if (!io.check || waiting.length === 0) return;
    const parts = waiting; waiting = [];
    let verdicts: ReturnType<typeof parseCheck> = [];
    try { verdicts = parseCheck((await io.check(buildCheck(question, parts, chunks, at, io.today))).text, parts.length); } catch (e) { if (io.stops?.(e)) throw e; }
    parts.forEach((p, i) => {
      const v = verdicts[i];
      if (v?.ok !== false || saysWhen(p, question)) place(p);
      else failed.push({ first: all().length === 0, text: p.text, why: `a second reader says its quote does not support it for this person${v.about ? ` (the quoted rule is for: ${v.about})` : ""}: say whom the rule is for, use the excerpt that fits their case, or leave it out` });
    });
  };
  /** Asked only what it costs, and the reply does not say: it tells who does the work, for instance. That is no answer, so the price is not in the documents (H27, 2 Jan). Not in the second try, which gives back only the points that failed. */
  const onlyCost = asksOnlyCost(question), noPrice = (parts: unknown[]) => onlyCost && !again && all().length === 0 && !PRICE_SAID.test(parts.map((p) => String((p as { text?: unknown } | null)?.text ?? "")).join(" ").replace(NO_ANSWER, " "));
  const NOT_THERE: ModelAnswer = { status: "not_in_documents", parts: [] };
  /** One reply, its points taken while it is written. Before the last look, no point is shown until it is known that no fact is missing. */
  const read = async (prompt: Prompt, last: boolean): Promise<ModelAnswer> => {
    const at = await pages, reader = new AnswerReader();
    let used = 0;
    const raw = parseModelAnswer((await io.call(prompt, (piece) => {
      reader.push(piece);
      const { status, missing, reason } = reader.fields;
      if (status === "answered") trips(reason);
      if (status !== "answered" || !(last || (typeof missing === "string" && missing.trim() === ""))) return;
      if (used === 0 && noPrice(reader.parts)) return; // they wait for the price, so none is shown that would be taken back
      for (; used < reader.parts.length; used++) { let part; try { part = readPart(reader.parts[used]); } catch { return; } take(part, at); }
    })).text);
    trips(raw.reason);
    if (raw.status === "answered" && (last || !raw.missing) && raw.parts.length > 0 && used === 0 && noPrice(raw.parts)) return NOT_THERE;
    if (raw.status === "answered" && (last || !raw.missing)) for (const part of raw.parts.slice(used)) take(part, at);
    await secondReader(at);
    return raw;
  };
  /** A failed call or an unusable reply is tried once more in the whole question. A reply that ran past its length limit or its time would do so again, so the second try asks for less. With a point on the page already, that is the answer, and the visitor is told that it was cut short. */
  const ask = async (prompt: Prompt, last: boolean): Promise<ModelAnswer> => {
    try { return await read(prompt, last); } catch (e) {
      if (io.stops?.(e)) throw e;
      if (shown.length + after.length > 0) { short = true; failed.length = 0; return { status: "answered", parts: [] }; }
      if (!(e instanceof BadOutput || e instanceof CallFailed) || spare-- <= 0) throw e;
      failed.length = 0; waiting = []; after = []; came = []; owed = null;
      const tooLong = /cut off|max_tokens/.test(e.message), less = tooLong || (e instanceof CallFailed && e.slow);
      const raw = await read(less ? { ...prompt, user: `${prompt.user}\n\n${tooLong ? "Your last reply was too long and was cut off. " : ""}Give at most three parts, the ones that matter most, each one short sentence with one quote.` } : prompt, last);
      short = raw.status === "answered" && (tooLong || (less && raw.parts.length >= 3));
      return raw;
    }
  };
  const prompt = (more: PromptMore = {}) => buildPrompt(question, chunks, { today: io.today, ...more });

  let raw = await ask(prompt(), false), second: FlowResult["second"];
  // A fact the excerpts do not show: search once more for it and ask with the new excerpts added.
  if (raw.missing && raw.status !== "handoff") {
    io.searching?.();
    const had = raw, found = await io.more(had.missing!, chunks).catch((e: unknown) => { if (io.stops?.(e)) throw e; return chunks; });
    second = { query: had.missing!, added: found.slice(chunks.length).map((c) => c.id) };
    // Nothing new to read, and nothing was found before: that stands.
    if (second.added.length > 0 || had.status === "answered") {
      if (second.added.length > 0) { chunks = found; pages = io.pages(found); }
      const at = await pages, keep = async () => { if (noPrice(had.parts)) return NOT_THERE; for (const part of had.parts) take(part, at); await secondReader(at); return had; };
      raw = await ask(prompt({ final: true }), true).catch((e: unknown) => { if (io.stops?.(e) || had.parts.length === 0) throw e; return keep(); });
      if (raw.status === "not_in_documents" && had.status === "answered" && had.parts.length > 0) raw = await keep();
    }
  }
  if (raw.status !== "answered") return { answer: { status: raw.status, parts: [], dropped: 0, problems: [], ...(raw.status === "handoff" ? { reason: raw.reason ?? "other" } : breaker ? { reason: "breaker" as const } : {}) }, chunks, ...(second ? { second } : {}) };

  // Points failed their check: say which and why, once. Whatever comes back only adds to what the visitor reads.
  let retry: FlowResult["retry"], problems = [...failed];
  const leftOf = (f: Failed): Left => (f.what ? { what: f.what } : f.about ?? {});
  let left: Left[] = problems.filter((f) => f !== owed).map(leftOf);
  if (problems.length > 0) {
    asked = failed.splice(0);
    try {
      const had = new Set(all()); again = true;
      await read(prompt({ final: true, problems: asked, shown: all().map((p) => p.text) }), true);
      // A point it gave up in silence, or changed for one about something else, is still one that the visitor does not get.
      const put = all().filter((p) => !had.has(p));
      const still = asked.filter((f) => !put.some((p) => answers(p, f)));
      left = still.filter((f) => f !== owed).map(leftOf);
      problems = still.map((f) => failed.find((x) => overlap(x.text, f.text) >= SAME_POINT) ?? f);
      retry = put.length === 0 ? "no_better" : problems.length === 0 ? "fixed" : "better";
    } catch (e) { if (io.stops?.(e)) throw e; retry = "failed"; }
  }
  // A date or a total that could not be confirmed: the rule it was worked out from is on the page, so the visitor gets that, first (31 Dec, part 2). Claude's own sentence for it, or else the page's words.
  const gone = owed as Failed | null, rule = gone && (gone.what || all().length > 0) ? gone.quotes ?? [] : [], cites = (p: VerifiedPart) => p.citations.some((c) => rule.some((q) => q.doc_id === c.doc_id && q.page === c.page && (q.quote.includes(c.quote) || c.quote.includes(q.quote))));
  if (rule.length > 0) {
    const rest = [...came, ...after]; came = rest.filter(cites); after = rest.filter((p) => !cites(p));
    if (!all().some(cites)) came.unshift({ text: `The page says: ${rule.slice(0, 2).map((c) => `“${c.quote.replace(/[.;,]+$/, "")}”`).join(" and ")}.`, citations: rule.slice(0, 2) });
  }
  const lost: Lost | undefined = gone && all().length > 0 ? gone.what ?? "main" : undefined;
  if (lost) io.lost?.(lost);
  showRest();
  // Last, so that nothing can take it out again: what a code's row says to do for safety, when the answer leaves it out.
  const answer: VerifiedAnswer = { status: shown.length > 0 ? "answered" : "unchecked", parts: shown, dropped: problems.length, problems: problems.map(({ text, why }) => ({ text, why })), ...(lost ? { lost } : {}), ...(left.length > 0 && shown.length > 0 ? { left } : {}), ...(breaker ? { reason: "breaker" as const } : {}), ...(raw.partial ? { partial: true } : {}), ...(short ? { short: true } : {}) };
  for (const part of withSafetyWords({ ...answer, parts: [...shown] }, chunks, question, io.contacts).parts.slice(shown.length)) show(part);
  return { answer, chunks, ...(second ? { second } : {}), ...(retry ? { retry } : {}) };
}
