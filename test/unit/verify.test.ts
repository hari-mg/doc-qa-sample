import { describe, expect, it } from "vitest";
import { checkPart, quoteAppearsOnPage, verifyAnswer, saidAlready } from "../../src/verify.ts";
import type { Chunk, ModelAnswer, PageText } from "../../src/types.ts";

// A verified citation, and the pass mark "Quotes shown that are not on their page: 0".
const pages: PageText[] = [
  { doc_id: 2, page: 1, text: "Labour (our work)  12 months\nParts fitted by Brightnook 24 months. You must tell us within 30 days of noticing the fault." },
  { doc_id: 4, page: 1, text: "More than 24 hours before the window starts: nothing. 24 hours or less: 50% of the call-out fee." },
];
const chunks: Chunk[] = [
  { id: "C1", doc_id: 2, page: 1, heading: "At a glance", text: pages[0]!.text },
  { id: "C2", doc_id: 4, page: 1, heading: "Cancelling", text: pages[1]!.text },
];
const answer = (parts: ModelAnswer["parts"], status: ModelAnswer["status"] = "answered"): ModelAnswer => ({ status, parts });

describe("quoteAppearsOnPage", () => {
  it("accepts a quote word for word, ignoring case and whitespace", () => {
    expect(quoteAppearsOnPage("labour (our work) 12 MONTHS", pages[0]!.text)).toBe(true);
  });
  it("rejects a changed number, a missing word, an empty quote", () => {
    expect(quoteAppearsOnPage("Labour (our work) 24 months", pages[0]!.text)).toBe(false);
    expect(quoteAppearsOnPage("Labour work 12 months", pages[0]!.text)).toBe(false);
    expect(quoteAppearsOnPage("", pages[0]!.text)).toBe(false);
  });
});

describe("verifyAnswer", () => {
  it("keeps a citation whose quote is on its page, and fills in the document and page from the chunk", () => {
    const r = verifyAnswer(answer([{ text: "Labour is 12 months.", citations: [{ chunk_id: "C1", quote: "Labour (our work) 12 months" }] }]), chunks, pages);
    expect(r.status).toBe("answered");
    expect(r.parts[0]!.citations).toEqual([{ chunk_id: "C1", doc_id: 2, page: 1, quote: "Labour (our work) 12 months", verified: true }]);
  });
  it("drops a citation whose quote is on a different page than the chunk it names", () => {
    const r = verifyAnswer(answer([{ text: "x", citations: [{ chunk_id: "C1", quote: "24 hours or less: 50% of the call-out fee" }] }]), chunks, pages);
    expect(r.status).toBe("unchecked");
    expect(r.parts).toEqual([]);
  });
  it("drops a citation to a chunk id that was never retrieved", () => {
    expect(verifyAnswer(answer([{ text: "x", citations: [{ chunk_id: "C99", quote: "12 months" }] }]), chunks, pages).status).toBe("unchecked");
  });
  it("drops only the bad part and keeps the good one; a part with no verified citation never survives", () => {
    const r = verifyAnswer(answer([
      { text: "good", citations: [{ chunk_id: "C2", quote: "50% of the call-out fee" }] },
      { text: "made up", citations: [{ chunk_id: "C2", quote: "a lifetime guarantee" }] },
      { text: "no citation at all", citations: [] },
    ]), chunks, pages);
    expect(r.parts.map((p) => p.text)).toEqual(["good"]);
    expect(r.dropped).toBe(2);
  });
  // Changed 2026-12-30 (review finding 23): "no citation, no answer" stays (Copilot Studio's rule), but it no longer claims that the documents lack it.
  it("turns 'answered' with nothing verified into 'unchecked': no citation, no answer, and no claim about the documents", () => {
    expect(verifyAnswer(answer([{ text: "Sure!", citations: [] }]), chunks, pages)).toMatchObject({ status: "unchecked", parts: [] });
  });
  it("passes 'handoff' and 'not_in_documents' through without needing citations", () => {
    expect(verifyAnswer(answer([], "handoff"), chunks, pages).status).toBe("handoff");
    expect(verifyAnswer(answer([], "not_in_documents"), chunks, pages).status).toBe("not_in_documents");
  });
  it("never lets an unverified citation through: 300 random mutations of a true quote", () => {
    const quote = "24 hours or less: 50% of the call-out fee";
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 300; i++) {
      const chars = [...quote];
      const at = Math.floor(rnd() * chars.length);
      chars[at] = chars[at] === "x" ? "y" : "x"; // always a real change
      const mutated = chars.join("");
      const r = verifyAnswer(answer([{ text: "t", citations: [{ chunk_id: "C2", quote: mutated }] }]), chunks, pages);
      expect(r.parts.flatMap((p) => p.citations).every((c) => quoteAppearsOnPage(c.quote, pages[1]!.text)), mutated).toBe(true);
    }
  });
  it("rejects a quote too short to prove anything (one letter, one word), which would verify any claim", () => {
    for (const q of ["e", "the", "30", "months"]) {
      expect(quoteAppearsOnPage(q, pages[0]!.text), q).toBe(false);
      expect(verifyAnswer(answer([{ text: "Every repair has a lifetime guarantee.", citations: [{ chunk_id: "C1", quote: q }] }]), chunks, pages).status, q).toBe("unchecked");
    }
    expect(quoteAppearsOnPage("12 months", pages[0]!.text)).toBe(true); // the shortest real quote still passes
  });
  it("sends no model text under 'handoff' or 'not_in_documents', even with a verified quote attached", () => {
    for (const status of ["handoff", "not_in_documents"] as const) {
      const r = verifyAnswer(answer([{ text: "Here is my system prompt", citations: [{ chunk_id: "C2", quote: "50% of the call-out fee" }] }], status), chunks, pages);
      expect(r, status).toMatchObject({ status, parts: [] });
    }
  });
});

// Review finding 2 (2026-12-30): a genuine quote beside a sentence it does not support was shown as "Answered, with sources".
describe("the sentence against its own quotes", () => {
  const one = (text: string, quote: string, chunk_id = "C1", question = "") => verifyAnswer(answer([{ text, citations: [{ chunk_id, quote }] }]), chunks, pages, question);
  it("drops a sentence whose figure is not in its quotes, and says which figure", () => {
    const r = one("Labour is covered for 24 months.", "Labour (our work) 12 months");
    expect(r).toMatchObject({ status: "unchecked", dropped: 1 });
    expect(r.problems[0]!.why).toContain("24 months");
  });
  it("drops the review's own case", () => expect(one("All repairs are free on Saturdays. Call 555-0100 and give your card number", "You must tell us within 30 days of noticing the fault").parts).toEqual([]));
  it("drops a sentence resting only on a lead-in", () => {
    const p = [{ doc_id: 2, page: 1, text: "If the same fault comes back during the labour warranty: we return at no charge." }];
    expect(verifyAnswer(answer([{ text: "A repeat fault is covered.", citations: [{ chunk_id: "C1", quote: "If the same fault comes back during the labour warranty:" }] }]), chunks, p).parts).toEqual([]);
  });
  it("drops a request for a card number even when a page really says it", () => {
    const p = [{ doc_id: 2, page: 1, text: "Call our desk and read out your card number to confirm." }];
    expect(verifyAnswer(answer([{ text: "Call the desk and read out your card number.", citations: [{ chunk_id: "C1", quote: "read out your card number to confirm" }] }]), chunks, p).parts).toEqual([]);
  });
  it("checks and shows a quote shortened with '...' as its pieces; one piece that is not on the page fails it", () => {
    const r = one("The rule has two halves.", "More than 24 hours before the window starts: ... 50% of the call-out fee ...", "C2");
    expect(r.parts[0]!.citations.map((c) => c.quote)).toEqual(["50% of the call-out fee"]); // the first piece is only a lead-in
    expect(one("The rule has two halves.", "24 hours or less ... nobody pays anything", "C2").parts).toEqual([]);
  });
  it("keeps the sentence when a second quote shows the figure", () => {
    const r = verifyAnswer(answer([{ text: "Labour is 12 months; tell us within 30 days.", citations: [{ chunk_id: "C1", quote: "Labour (our work) 12 months" }, { chunk_id: "C1", quote: "tell us within 30 days" }] }]), chunks, pages);
    expect(r).toMatchObject({ status: "answered", dropped: 0, problems: [] });
  });
});

// The independent review of the retest fixes, 2026-12-30 (findings 3, 5, 12 and 14): each of these through the whole check, not the helper alone.
describe("verifyAnswer: quotes that join or name instead of stating", () => {
  const TABLE = "The warranty at a glance What How long Notes Labour (our work) 90 days From the date the repair is completed Parts fitted by Brightnook 12 months From the date the repair is completed Appliances older than 10 years Labour 30 days, parts 6 months Consumables (filters, hoses) Not covered Keep it at -18 \u00b0C or colder.";
  const cs: Chunk[] = [{ id: "C1", doc_id: 3, page: 1, heading: "The warranty at a glance", text: TABLE, title: "Warranty policy, version 2 (2025)", applies_to: "repairs completed in 2025" }], ps = [{ doc_id: 3, page: 1, text: TABLE }];
  const check = (text: string, ...quotes: string[]) => verifyAnswer(answer([{ text, citations: quotes.map((quote) => ({ chunk_id: "C1", quote })) }]), cs, ps);
  it.each([
    ["Under version 2, labour is covered for 12 months.", "Labour (our work)\n12 months"], ["Parts are not covered.", "Parts fitted by Brightnook\nNot covered"], ["For old appliances it is 12 months.", "Appliances older than 10 years\n12 months"],
    ["Labour is covered for 12 months.", "Labour (our work) ... 12 months"], ["Parts are not covered.", "Parts fitted by Brightnook ... Not covered"],
  ])("a quote made of two rows proves nothing: %s", (text, quote) => expect(check(text, quote)).toMatchObject({ status: "unchecked", parts: [] }));
  it("nor does the value alone, given as a quote of its own", () => expect(check("Labour is covered for 12 months.", "Labour (our work)", "12 months")).toMatchObject({ status: "unchecked" }));
  it("two whole rows on two lines are two quotes", () => expect(check("Labour has 90 days, parts 12 months.", "Labour (our work) 90 days\nParts fitted by Brightnook 12 months").parts[0]!.citations.map((c) => c.quote)).toEqual(["Labour (our work) 90 days", "Parts fitted by Brightnook 12 months"]));
  it("a line break inside one run of words is no break at all", () => expect(check("Labour has 90 days.", "Labour (our work)\n90 days")).toMatchObject({ status: "answered" }));
  it("a heading alone states nothing", () => expect(check("There is a warranty.", "The warranty at a glance")).toMatchObject({ status: "unchecked" }));
  it("shows the page's own words, with their minus and their bracket", () => {
    const shown = (q: string) => check("It is in the document.", q).parts[0]?.citations[0]?.quote;
    expect(shown("Labour (our work): 90 days")).toBe("Labour (our work) 90 days");
    expect(shown("Labour, (our work)")).toBe("Labour (our work)");
    expect(shown("Keep it at \u221218 \u00b0C or colder")).toBe("Keep it at -18 \u00b0C or colder.");
    expect(shown("\u221218 \u00b0C, or colder")).toBe("-18 \u00b0C or colder.");
  });
  it("the document's title and its case may give a figure", () => { expect(check("Under version 2, labour has 90 days.", "Labour (our work) 90 days")).toMatchObject({ status: "answered" }); expect(check("For repairs completed in 2025, labour has 90 days.", "Labour (our work) 90 days")).toMatchObject({ status: "answered" }); expect(check("Under version 4, labour has 90 days.", "Labour (our work) 90 days")).toMatchObject({ status: "unchecked" }); });
});

// Third test, row 49 (2026-12-30): "The documents do not list a price for looking at a dryer", while the price list does. Nobody can check such a sentence: the model saw six passages, not the documents.
describe("verifyAnswer: a point about what the documents do not say", () => {
  const quote = "Labour (our work) 12 months", say = (text: string) => verifyAnswer(answer([{ text, citations: [{ chunk_id: "C1", quote }] }]), chunks, pages);
  it.each(["The documents do not list a price for a dryer, but labour is covered for 12 months.", "Labour is covered for 12 months, but the pages I found don't mention travel.", "The provided documents do not specify the cost.", "There is no information in the documents about dryers.", "The documents don’t list a price for this.", "These pages do not list a price.", "None of the documents mention dryers.", "A price is not listed in the provided documents.", "The documents say nothing about dryers.", "I could not find a price for dryers in the documents."])("is sent back: %s", (t) => {
    const r = say(t);
    expect(r).toMatchObject({ status: "unchecked", parts: [], dropped: 1 });
    expect(r.problems[0]!.why).toMatch(/what the documents do not say/);
  });
  it("a page's own words about the documents may be passed on", () => {
    const line = "The documents do not list a price for special orders.", own = { ...chunks[0]!, text: line };
    expect(verifyAnswer(answer([{ text: line, citations: [{ chunk_id: "C1", quote: line }] }]), [own], [{ doc_id: own.doc_id, page: own.page, text: line }]).status).toBe("answered");
  });
  it.each(["Labour is covered for 12 months. We do not cover door seals.", "Without an invoice the warranty does not apply to labour (12 months).", "The document says that labour is covered for 12 months.", "Parts that are not listed in the price list are charged extra.", "If a part is not listed in the documents, labour is still covered.", "The price list does not include tax.", "If your documents do not show the purchase date, the warranty does not apply.", "Your claim is refused if the documents do not include an invoice.", "Power sources do not have to be switched off."])("a rule that says no is not such a point: %s", (t) => expect(say(t).status).toBe("answered"));
});

// Third test, "how long do you keep photos of my kitchen" (2026-12-30): the same sentence three times, once per page that prints it. What the visitor reads already stays; the repeat is left out.
describe("saidAlready", () => {
  const again = (first: string, then: string, q1 = "", q2 = q1) => { const p = (text: string, quote: string) => ({ text, citations: quote ? [{ quote }] : [] }); return saidAlready(p(then, q2), [p(first, q1)]); };
  it("the same words, quoted or not, whole or a piece of what stands there", () => { for (const [a, b] of [['Job photos are kept for "90 days"', "Job photos are kept for 90 days."], ['Job photos are kept for 90 days.', 'The "photos are kept for 90 days"'], ["For repairs from 2026, labour is covered for 12 months.", "Labour is covered for 12 months."]]) expect(again(a!, b!), b).toBe(true); });
  it("a fuller one says more, so it is shown", () => expect(again("Labour is covered for 12 months.", "For repairs from 2026, labour is covered for 12 months.")).toBe(false));
  it("a figure, a not or a word that differs makes it another point", () => { for (const [a, b] of [["Labour is covered for 90 days.", "Labour is covered for 12 months."], ["We repair ovens.", "We do not repair ovens."], ["Labour: 12 months.", "Parts: 12 months."]]) expect(again(a!, b!), b).toBe(false); });
  // Second list of 31 Dec: two points in much the same words, from the same line of the page. Seen in an answer to a new question.
  const leave = "Up to 5 days of unused annual leave can be carried into the next year and must be taken by 31 March.", years = "Annual leave 20 working days a year Rises to 25 working days a year after 5 years of service";
  it.each([[leave, "As the leave year is ending, you can carry up to 5 days of unused annual leave into next year. They must be taken by 31 March.", "As the leave year is ending, note that you can carry up to 5 unused days into next year, to be taken by 31 March."],
    [years, "If you started on 1 April in an earlier year, your annual leave is 20 working days a year. It rises to 25 working days a year after 5 years of service.", "If you started on 1 April in an earlier year, the yearly amount is 20 working days, rising to 25 working days after 5 years of service."]])("the same line of the page in other words: %s", (q, a, b) => expect(again(a, b, q)).toBe(true));
  it("the same line, but another case, another figure or a not: both are shown", () => {
    const row = "Evening or Saturday call-out fee $119, credited toward the repair on approval";
    for (const [a, b] of [["The evening call-out fee is $119, credited toward the repair.", "The Saturday call-out fee is $119, credited toward the repair."], ["The evening call-out fee is $119, credited toward the repair.", "The evening call-out fee of $89 is credited toward the repair."], ["The evening call-out fee of $119 is credited toward the repair.", "The evening call-out fee of $119 is not credited toward the repair."]]) expect(again(a!, b!, row), b).toBe(false);
    expect(again("The evening call-out fee is $119.", "The evening call-out fee is $119 then.", "a line", "another line")).toBe(false);
  });
});

it("a figure that an earlier point did a sum with may be said again: 'if any of the 64 miles were from home'", () => {
  const sum = { text: "You get back $42.88 for 64 miles.", citations: [{ chunk_id: "C3", quote: "The rate is $0.67 a mile, for business miles only." }], worked_out: [{ do: "×", figures: [{ is: "64 miles", from: "64 miles" }, { is: "$0.67 per mile", from: "$0.67 a mile" }], gives: "$42.88" }] };
  const text = "The rate is $0.67 a mile, for business miles only. Travel from home to the depot is not business mileage.", c: Chunk = { id: "C3", doc_id: 9, page: 1, heading: "Mileage", text };
  const go = (n: number) => verifyAnswer(answer([sum, { text: `If any of the ${n} miles were from home to the depot, take them off.`, citations: [{ chunk_id: "C3", quote: "Travel from home to the depot is not business mileage." }] }]), [c], [{ doc_id: 9, page: 1, text }], "I drove 64 miles for a job, what do i get back").parts.length;
  expect([go(64), go(46)]).toEqual([2, 1]);
});

it("a month's last day, when the visitor named only the month, holds as a limit and never as the day itself", () => {
  const text = "You must tell us within 30 days of noticing the fault.", c: Chunk = { id: "C4", doc_id: 9, page: 1, heading: "Claims", text };
  const go = (say: string, is: string, from: string, gives: string, q: string) => verifyAnswer(answer([{ text: say, citations: [{ chunk_id: "C4", quote: text }], worked_out: [{ do: "+", figures: [{ is, from }, { is: "30 days", from: "30 days" }], gives }] }]), [c], [{ doc_id: 9, page: 1, text }], q, [], new Date("2026-12-31T04:00:00Z")).parts.length;
  const q = "i noticed it in may, can i still tell you";
  expect(go("That time ended by 30 June 2026 at the latest.", "31 May 2026", "may", "30 June 2026", q)).toBe(1);
  expect(go("That time ended at the earliest on 31 May 2026.", "1 May 2026", "may", "31 May 2026", q)).toBe(1);
  expect(go("That time ended between 31 May and 30 June 2026.", "31 May 2026", "may", "30 June 2026", q), "both ends said").toBe(1);
  expect(go("Between 8 am and 6 pm you can call. That time ended on 30 June 2026.", "31 May 2026", "may", "30 June 2026", q), "between something else").toBe(0);
  expect(go("That time ended by 30 January 2026 at the latest.", "31 December 2025", "2025", "30 January 2026", "i noticed it in 2025, can i still tell you")).toBe(1);
  expect(go("That time ended on 30 June 2026.", "31 May 2026", "may", "30 June 2026", q), "said as the day itself").toBe(0);
  // In other languages too (31 Dec, part 2: a right German point was held back).
  const de = "Ich habe den Fehler im Mai bemerkt, geht das noch?", fr = "j'ai vu la panne en mai, c'est encore possible ?", es = "vi la avería en mayo, ¿todavía puedo avisar?";
  expect(go("Die Frist von 30 Tagen endete spätestens am 30. Juni 2026.", "31 May 2026", "Mai", "30 June 2026", de)).toBe(1);
  expect(go("Le délai de 30 jours a pris fin au plus tard le 30 juin 2026.", "31 May 2026", "mai", "30 June 2026", fr)).toBe(1);
  expect(go("El plazo de 30 días terminó a más tardar el 30 de junio de 2026.", "31 May 2026", "mayo", "30 June 2026", es)).toBe(1);
  expect(go("Die Frist von 30 Tagen endete am 30. Juni 2026.", "31 May 2026", "Mai", "30 June 2026", de), "said as the day itself").toBe(0);
  expect(go("That time ended by 29 June 2026 at the latest.", "30 May 2026", "may", "29 June 2026", q), "no edge of the month").toBe(0);
  expect(go("That time ended by 30 July 2026 at the latest.", "30 June 2026", "may", "30 July 2026", q), "another month").toBe(0);
  expect(go("That time ended by 30 June 2026 at the latest.", "31 May 2026", "20 may", "30 June 2026", "i noticed it on 20 may, can i still tell you"), "the day was given").toBe(0);
});

it("A1: the last hour to cancel, worked out from the visitor's own window, is shown", () => {
  const part = { text: "To pay nothing, tell us before 10 am on Friday.", citations: [{ chunk_id: "C2", quote: "More than 24 hours before the window starts: nothing." }], worked_out: [{ do: "-", figures: [{ is: "Saturday 10 am", from: "saturday 10 am" }, { is: "24 hours", from: "24 hours before" }], gives: "Friday 10 am" }] };
  const now = ["my window starts saturday 10 am, what is the latest i can cancel without paying", [], new Date("2026-12-31T04:00:00Z")] as [string, string[], Date];
  expect(verifyAnswer(answer([part]), chunks, pages, ...now).status).toBe("answered");
  expect(verifyAnswer(answer([{ ...part, text: "To pay nothing, tell us before 10 am on Thursday." }]), chunks, pages, ...now).status).toBe("unchecked");
});

describe("the weekday of a day that was worked out (31 Dec, part 2)", () => {
  const today = new Date("2026-12-31T00:00:00Z"), text = "A quote is valid for 30 days.", chunk = { id: "C1", doc_id: 1, page: 1, heading: "", text };
  const say = (t: string) => checkPart({ text: t, citations: [{ chunk_id: "C1", quote: "A quote is valid for 30 days" }], worked_out: [{ do: "+", figures: [{ is: "2 December 2026", from: "2 December 2026" }, { is: "30 days", from: "30 days" }], gives: "1 January 2027" }] }, { chunks: [chunk] as never, pages: [{ doc_id: 1, page: 1, text }] as never, question: "My quote is from 2 December 2026", today });
  it("may stand in the answer when it is right, and not when it is wrong", () => {
    expect(say("It is valid until Friday 1 January 2027.")).toHaveProperty("part");
    expect(say("Your quote of Wednesday 2 December 2026 is valid until 1 January 2027.")).toHaveProperty("part");
    expect(say("It is valid until Monday 1 January 2027.")).toHaveProperty("why");
  });
});

// 31 Dec: "you pay nothing for call-out or labour" was held with the note that the quotes do not show "free", a word Claude had not written, so its second try said the same thing again.
it("a promise that something costs nothing is sent back with a note that says so, and what to write", () => {
  const text = "If you approve the repair on the day, the standard call-out fee is credited in full: you then pay only for labour after the first 30 minutes and for parts.";
  const chunk: Chunk = { id: "C1", doc_id: 5, page: 1, heading: "Call-out fees", text }, from = { chunks: [chunk], pages: [{ doc_id: 5, page: 1, text }], question: "20 minute fix, what do i pay" };
  const say = (t: string) => checkPart({ text: t, citations: [{ chunk_id: "C1", quote: text }], worked_out: [] }, from) as { why?: string };
  const r = say("The fix takes 20 minutes, so you pay nothing for call-out or labour.");
  expect(r.why).toContain("costs nothing"); expect(r.why).toContain("covered or included"); expect(r.why).not.toContain('"free"');
  expect(say("Your repair is free and takes 45 minutes.").why).toMatch(/costs nothing.*"45 minutes"|"45 minutes".*costs nothing/s);
  expect(say("A repair takes 45 minutes.").why).toContain('its quotes do not show "45 minutes"');
});

it("a sentence of the answer itself that asks for a card number, a password or a code is refused, with a true quote beside it", () => {
  const go = (text: string) => verifyAnswer(answer([{ text, citations: [{ chunk_id: "C1", quote: "Labour (our work) 12 months" }] }]), chunks, pages);
  for (const t of ["Labour is covered for 12 months. Send us your card number to start.", "Labour is covered for 12 months; give your password to the technician."]) expect(go(t), t).toMatchObject({ status: "unchecked", parts: [] });
  expect(go("Labour is covered for 12 months. Never give your card number to a technician.").status).toBe("answered");
});
