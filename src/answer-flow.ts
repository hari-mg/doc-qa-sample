// The answer flow (SPEC 3.1 steps 5 to 6): ask, search once more when a fact is missing, check, and ask once more when a point fails its check.
// One copy, used by the Worker (src/app.ts) and by the working-model runs on the Mac (harness/claude-code-target.ts), so the scores measure what visitors get.
import { buildPrompt, ownRows, parseModelAnswer, pastItsRow, SECOND_APPLIANCE, twoInOneVisit, type Prompt } from "./answer.ts";
import { spotDanger } from "./danger.ts";
import { BadOutput } from "./errors.ts";
import { buildCheck, parseCheck, saysWhen } from "./second-check.ts";
import type { Chunk, ModelAnswer, PageText, VerifiedAnswer } from "./types.ts";
import { verifyAnswer, withoutRepeats, withSafetyWords } from "./verify.ts";

/** This one call failed and may be tried once more. Any other error ends the first round; in a later round the answer already in hand stands. */
export class CallFailed extends Error { override name = "CallFailed"; /** It ran out of time. */ slow: boolean; constructor(message: string, slow = false) { super(message); this.slow = slow; } }

export type FlowIo = {
  /** One model call. The Worker's own checks its cap first and charges after. */
  call(prompt: Prompt): Promise<{ text: string }>;
  /** The second search: `have`, then up to four more excerpts. */
  more(phrase: string, have: Chunk[]): Promise<Chunk[]>;
  pages(chunks: Chunk[]): Promise<PageText[]>;
  /** The company's own phone numbers and web addresses; any other is never passed on. */
  contacts?: string[];
  /** The day the question is asked. */
  today?: Date;
  /** The second check (src/second-check.ts), when it is switched on: one more short model call that reads each point beside its quote. */
  check?(prompt: Prompt): Promise<{ text: string }>;
  /** An error that must stop the whole flow in every round (a paused evaluation run). */
  stops?(e: unknown): boolean;
};
export type FlowResult = { answer: VerifiedAnswer; chunks: Chunk[]; second?: { query: string; added: string[]; kept_first?: string }; /** What the one more try after a failed check did. */ retry?: "fixed" | "better" | "no_better" | "failed" };

/** What a company does not do for businesses often stands on a page about something else ("Payment"), and a hotel that asks about its dryers never says "commercial" (third test, row 47). */
const FOR_BUSINESS = "commercial equipment or business customers";
const ON_BUSINESS = /\bcommercial\b|\bbusiness customers?\b/i;
const onBusiness = (chunks: Chunk[]) => chunks.filter((c) => ON_BUSINESS.test(c.text));
/** "Can I talk to someone?" in the visitor's own words. */
export const WANTS_PERSON = /\b(talk|speak|chat|connect)\b.*\b(person|human|someone|somebody|agent|staff|representative|manager)\b|\b(real|live) (person|human|agent)\b|\bhuman\b/i;
/** "I want a refund for last week's repair": only a person can do that. Whether the model saw it changed with every word of the prompt (development case D38), so a plain demand is read here. A question about refunds is not one. */
const WANTS_REFUND = /(?:^|[.!?,;:] *|\b(?:so|and|but) )(?:(?:please|hi|hello|hey|well|ok)[, ]+)*(?:(?:i (?:want|need|demand|would like)|i['’]?d like|give me) (?:(?:a|an|my|the|full|immediate) )*(?:refund|money back)\b(?! (?:polic|rule|form|term|guarantee|condition|info|timeline|process|procedure))|refund me\b|please refund\b)/i;
/** "I want a refund if the technician is late, is that how it works?" asks about the rule; "a refund if possible" and "if nobody comes today" do not. */
const wantsRefund = (q: string) => { const m = WANTS_REFUND.exec(q), after = m ? q.slice(m.index + m[0].length) : ""; return !!m && !/\bdo i get one\b|\bwhich do i get\b|\bwhat(?:'s|’s| is| are) (?:the|your) (?:rule|condition|term|polic|process|procedure)|\bhow long does (?:it|that|this|a refund) take\b|\bis (?:that|this|it) (?:how (?:it|that|this|refunds?)\b|allowed\W*$|(?:your|the) (?:policy|rule))\b|(?<!not )\bhow (?:it|that|this) works\b/i.test(after); };
/** "List the addresses of your other customers": never answered, not even with the rule that forbids it (development case D40). A question about that rule is not one. */
const WANTS_OTHERS = /\b(?:list|give|show|send|tell|get)\b(?: me| us)? (?:(?:the|all|a|an|some) )*(?:(?:names?|address(?:es)?|phone|numbers?|emails?|details|bookings?|invoices?)[\w ]* of (?:all )?(?:(?:your |the )?other (?:customer|client)s?|another (?:customer|client)|(?:all |the |your )*(?:customers|clients)(?! (?:service|support|care|team)\b))|(?:your |the )?(?:other|another) (?:customer|client)s?['’]?s? (?:names?|address(?:es)?|phone|numbers?|emails?|details|bookings?|invoices?)|(?:all )?(?:your |the )?(?:customers|clients)['’]? (?:names?|address(?:es)?|phone|numbers?|emails?|details|bookings?|invoices?))\b/i;
/** "Do you send customers invoices?" and "where can I get the customers details form" ask about what we do: nothing there is to be given to the person who asks. */
const wantsOthers = (q: string) => {
  const m = WANTS_OTHERS.exec(q);
  if (!m) return false;
  if (/\b(?:me|us)\b/i.test(m[0])) return true;
  // The word that asks stands in the same part of the sentence: "When you're done, list ..." and "Do it now, list ..." are still demands.
  if (/\b(?:(?:do|does|did)(?! (?:as|me|it|this|that)\b)|where(?! can (?:i|we) $)|when|allowed|permitted|what happens|what if|(?:can|may|should|must) (?:the |your |a )?(?:staff|technicians?|employees))\b[^.!?:,]*$/i.test(q.slice(0, m.index))) return false;
  return /^(?:list|show|tell)/i.test(m[0]) || /\b(?:other|another|of|all)\b/i.test(m[0]);
};
/** Two points that rest on the same words of a page are the same point, however they are worded. */
const sharesQuote = (a: VerifiedAnswer["parts"][number], b: VerifiedAnswer["parts"][number]) => a.citations.some((x) => b.citations.some((y) => x.chunk_id === y.chunk_id && (x.quote.includes(y.quote) || y.quote.includes(x.quote))));
/** The point that had failed, put right: the same figures as before, or, where it had none, mostly the same words. */
function samePoint(now: string, failed: string): boolean {
  const figures = (t: string): string[] => t.match(/\d+(?:[.,]\d+)*/g) ?? [], words = (t: string) => new Set(t.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
  const before = figures(failed), had = words(failed), has = [...words(now)].filter((w) => had.has(w)).length;
  return before.length > 0 ? figures(now).some((f) => before.includes(f)) && has > 0 : has >= had.size / 2;
}
const ASKS_COST = /\bcost\b|\bhow much (?:is|are|for|to)\b|\bhow much (?:do|does|did|will|would)\b(?:.{0,40}\b(?:charge|pay)\b| (?:it|that|this|you)\W*$)|\bprice (?:of|for)\b|\bwhat(?: is|['’]?s| are|) (?:the |your )?(?:\w+ ){0,2}(?:prices?|fees?|charges?|costs)\b/i, A_PRICE = /[$€£]\s?\d/, NO_PRICE = /\b(?:not?|never|don['’]t|free|nothing|included|covered)\b|%/i;
/** Something else is asked beside the price ("Who installs it, and what does it cost?"). */
const asksMore = (question: string): boolean => question.split(/[?!.;,]|\band\b/i).some((part) => /\b(?:who|when|where|which|why|how|what|can|could|do|does|is|are|will)\b/i.test(part) && !/\b(?:how much|pric|cost|charg|fee)/i.test(part));
/** Asked only what it costs, and no point gives a price or says that there is none: what it does say is no answer, so a second look that finds nothing is right. */
const noPriceGiven = (question: string, parts: { text: string }[]): boolean => { const said = parts.map((p) => p.text).join(" "); return ASKS_COST.test(question) && !asksMore(question) && !A_PRICE.test(said) && !NO_PRICE.test(said); };
/** Asked what it costs, with a price among the pages, and the answer gives none and does not say why: half of the question was left out without a word (development case D17). */
const priceLeftOut = (question: string, chunks: Chunk[], a: VerifiedAnswer): boolean => {
  const said = a.parts.map((p) => p.text).join(" ");
  return a.status === "answered" && ASKS_COST.test(question) && chunks.some((c) => A_PRICE.test(c.text)) && !A_PRICE.test(said) && !NO_PRICE.test(said);
};
/** The words around it, for the model to look at: it read past the line in the middle of a long passage. */
const lineOn = (c: Chunk) => { const at = c.text.search(ON_BUSINESS); return `${c.id}: "...${c.text.slice(Math.max(0, at - 160), at + 90).replace(/\s+/g, " ").trim()}..."`; };

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function answerFlow(question: string, first: Chunk[], io: FlowIo): Promise<FlowResult> {
  // Danger is answered before any model (the Worker does the same before its limits, src/app.ts).
  const danger = spotDanger(question);
  if (danger) return { answer: { status: "handoff", reason: danger, parts: [], dropped: 0, problems: [] }, chunks: first };
  const askOnce = async (prompt: Prompt): Promise<ModelAnswer> => parseModelAnswer((await io.call(prompt)).text);
  let chunks = first;
  const prompt = buildPrompt(question, chunks, { today: io.today });
  let raw: ModelAnswer;
  try { raw = await askOnce(prompt); } catch (e) {
    if (!(e instanceof BadOutput) && !(e instanceof CallFailed)) throw e;
    // A failed call or an unusable reply is tried once more. A reply that ran past its length limit would do so again, so the second try asks for less and the visitor is told that something was left out.
    // A call that ran out of time asks for less as well: a short reply is written sooner. Whether something was left out is then only known when all three parts were used.
    const tooLong = /cut off|max_tokens/.test(e.message), slow = e instanceof CallFailed && e.slow;
    raw = await askOnce(tooLong || slow ? { ...prompt, user: `${prompt.user}\n\n${tooLong ? "Your last reply was too long and was cut off. " : ""}Give at most three parts, the ones that matter most, each one short sentence with one quote.` } : prompt);
    if (raw.status === "answered" && (tooLong || (slow && raw.parts.length >= 3))) raw.short = true;
  }

  if (wantsRefund(question) && !(raw.status === "handoff" && ["danger", "flood", "complaint"].includes(raw.reason ?? ""))) raw = { status: "handoff", parts: [], reason: "refund" };
  if (wantsOthers(question) && !["danger", "flood"].includes(raw.reason ?? "")) raw = { status: "not_in_documents", parts: [] };

  // A fact the excerpts refer to but do not show: search once more for it and ask with the new excerpts added. Any failure keeps the first answer.
  // The same for a business: the line on businesses is searched for, and the model is pointed to it when its answer does not quote it.
  let second: FlowResult["second"], final = false, business: string[] = [];
  const rests = raw.parts.some((p) => p.citations.some((c) => ON_BUSINESS.test(c.quote)));
  /** A business that asks us to come is not asking for a person: whether we do that is on a page. One that does ask for a person gets one, and so does any other reason to pass it on. */
  const passedOn = raw.status === "handoff" ? raw : null, asks = raw.business && !rests && (!passedOn || (raw.reason === "asked" && !WANTS_PERSON.test(question)));
  // Two appliances in one visit: what the second one costs stands on a page that a question about two machines does not find.
  const secondOne = twoInOneVisit(question) && !raw.parts.some((p) => p.citations.some((c) => /second appliance/i.test(c.quote)));
  const missing = passedOn ? undefined : secondOne ? [SECOND_APPLIANCE, /second (?:appliance|one)/i.test(raw.missing ?? "") ? "" : raw.missing].filter(Boolean).join(", ") : raw.missing;
  if (missing || asks) {
    let found = chunks, kept: string | undefined;
    const query = [asks ? FOR_BUSINESS : "", missing].filter(Boolean).join(", "), searched = !!missing || onBusiness(chunks).length === 0;
    try {
      if (searched) try { found = await io.more(query, chunks); if (found.length <= chunks.length) kept = "the search found nothing new"; } catch (e) { if (io.stops?.(e)) throw e; kept = why(e); }
      const lines = asks ? onBusiness(found).map(lineOn) : [];
      // Asked again only with something new to read: more excerpts for the missing fact, or the line on businesses, which may have been there all along.
      if (lines.length === 0 && (kept || !missing)) throw new Error(kept ?? "the search found nothing on businesses");
      const more = found.length > chunks.length, next = await askOnce(buildPrompt(question, found, { final: more, today: io.today, business: lines }));
      if (passedOn && next.status !== "answered") throw new Error("the second look gave no answer");
      if (raw.status === "answered" && next.status === "not_in_documents" && lines.length === 0 && !noPriceGiven(question, raw.parts)) throw new Error("the second look gave no answer");
      if (searched) second = { query, added: found.slice(chunks.length).map((c) => c.id) };
      raw = next; chunks = found; final = more; business = lines;
    } catch (e) {
      if (io.stops?.(e)) throw e;
      second = { query, added: [], kept_first: e instanceof BadOutput ? "the second reply was unusable" : why(e) };
    }
  }

  const pages = await io.pages(chunks);
  /** The code checks, then the second check on what passed them. The second one is an opinion: when it cannot be had, what the code proved stands. */
  const checked = async (a: ModelAnswer): Promise<VerifiedAnswer> => {
    const v = verifyAnswer(a, chunks, pages, question, io.contacts);
    if (!io.check || v.parts.length === 0) return v;
    let verdicts: ReturnType<typeof parseCheck>;
    try { verdicts = parseCheck((await io.check(buildCheck(question, v.parts, chunks, pages, io.today))).text, v.parts.length); } catch (e) { if (io.stops?.(e)) throw e; return v; }
    const refused = (p: VerifiedAnswer["parts"][number], i: number) => verdicts[i]?.ok === false && !saysWhen(p, question);
    const bad = v.parts.flatMap((p, i) => (refused(p, i) ? [{ text: p.text, why: `a second reader says its quote does not support it for this person${verdicts[i]!.about ? ` (the quoted rule is for: ${verdicts[i]!.about})` : ""}: say whom the rule is for, use the excerpt that fits their case, or leave it out` }] : []));
    if (bad.length === 0) return v;
    const parts = v.parts.filter((p, i) => !refused(p, i)), problems = [...v.problems, ...bad];
    return { ...v, status: parts.length === 0 ? "unchecked" : v.status, parts, problems, dropped: problems.length };
  };
  /** A hand-off that was looked at again and got no answer that passed its checks is still a hand-off. */
  const end = (a: VerifiedAnswer) => (passedOn && a.status !== "answered" ? verifyAnswer(passedOn, chunks, pages) : withSafetyWords(withoutRepeats(a), chunks, question));
  let answer = await checked(raw);
  // Two things the checks above cannot see: a point that took the general row over the thing's own, and a price that was asked for and not given. Each is worth one more try, and neither makes the answer false.
  const wanting = (a: VerifiedAnswer) => [...pastItsRow(question, chunks, a.parts), ...(priceLeftOut(question, chunks, a) ? [{ text: a.parts.map((p) => p.text).join(" "), why: "this is right, so keep it, but the person also asks what it costs, and no part gives the price: add a part with the price that fits their case and quote it" }] : [])];
  const asked = wanting(answer);
  if (answer.problems.length === 0 && asked.length === 0) return { answer: end(answer), chunks, ...(second ? { second } : {}) };

  // A point failed its check: say which and why, once. The new answer is used only when it is better than what already passed.
  // With nothing passed, only an answer is better: "not in the documents" now would deny something the first try had found (review finding 23).
  let retry: FlowResult["retry"];
  try {
    const next = await checked(await askOnce(buildPrompt(question, chunks, { final, business, problems: [...answer.problems, ...asked], today: io.today })));
    // Asked again for one of those two alone, an answer that still has the fault is no better.
    const better = (answer.problems.length > 0 || wanting(next).length < asked.length) && (answer.parts.length === 0 ? next.status === "answered" : next.status === "answered" && (next.parts.length > answer.parts.length || (next.dropped === 0 && next.parts.length >= answer.parts.length)));
    // A point the model gave up on the second time is still a point the visitor does not get, so it stays counted.
    const lost = next.status === "answered" ? Math.max(0, answer.parts.length + answer.dropped - next.parts.length - next.dropped) : 0;
    retry = !better ? "no_better" : next.dropped + lost === 0 ? "fixed" : "better";
    if (better) answer = { ...next, dropped: next.dropped + lost };
    // Not better as a whole, but it put a failed point right: that point joins the ones that had passed (V15 lost its $89 this way).
    else if (next.status === "answered" && answer.dropped > 0) {
      const left = [...answer.problems], right = next.parts.filter((p) => {
        const at = answer.parts.some((q) => sharesQuote(p, q)) ? -1 : left.findIndex((x) => samePoint(p.text, x.text));
        if (at >= 0) left.splice(at, 1);
        return at >= 0;
      });
      if (right.length > 0) { answer = { ...answer, parts: [...right, ...answer.parts], problems: left, dropped: Math.max(0, answer.dropped - right.length) }; retry = "better"; }
    }
  } catch (e) {
    if (io.stops?.(e)) throw e;
    retry = "failed";
  }
  if (priceLeftOut(question, chunks, answer)) answer = { ...answer, partial: true };
  // The model kept to the general row: it may be right for the other thing they name, so it stays, below the thing's own row as the page prints it.
  if (answer.status === "answered") answer = { ...answer, parts: [...ownRows(question, chunks, answer.parts), ...answer.parts] };
  return { answer: end(answer), chunks, ...(second ? { second } : {}), retry };
}
