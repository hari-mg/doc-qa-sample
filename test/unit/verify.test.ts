import { describe, expect, it } from "vitest";
import { quoteAppearsOnPage, verifyAnswer, withoutRepeats } from "../../src/verify.ts";
import type { Chunk, ModelAnswer, PageText } from "../../src/types.ts";

// SPEC 3.1 step 6, section 1 ("Verified citation") and pass mark "Quotes shown that are not on their page: 0".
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

// Third test, "how long do you keep photos of my kitchen" (2026-12-30): the same sentence three times, once per page that prints it.
describe("withoutRepeats", () => {
  const cite = (page: number) => ({ chunk_id: `C${page}`, doc_id: 1, page, quote: "Job photos are kept for 90 days", verified: true as const });
  const said = (...texts: string[]) => withoutRepeats({ status: "answered", dropped: 0, problems: [], parts: texts.map((text, i) => ({ text, citations: [cite(i + 1)] })) }).parts;
  it("a point said again is shown once, with every source", () => {
    const parts = said('Job photos are kept for "90 days"', "Job photos are kept for 90 days.", 'The "photos are kept for 90 days"');
    expect(parts.map((p) => p.text)).toEqual(['Job photos are kept for "90 days"']);
    expect(parts[0]!.citations.map((c) => c.page)).toEqual([1, 2, 3]);
  });
  it("the fuller one stays, whichever comes first", () => expect(said("Labour is covered for 12 months.", "For repairs from 2026, labour is covered for 12 months.").map((p) => p.text)).toEqual(["For repairs from 2026, labour is covered for 12 months."]));
  it("two points that differ in a figure, a not or a word both stay", () => { for (const [a, b] of [["Labour is covered for 90 days.", "Labour is covered for 12 months."], ["We repair ovens.", "We do not repair ovens."], ["Labour: 12 months.", "Parts: 12 months."]]) expect(said(a!, b!)).toHaveLength(2); });
});
