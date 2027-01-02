import { describe, expect, it } from "vitest";
import { checkPart, quoteAppearsOnPage, withSafetyWords } from "../../src/verify.ts";

// 2 Jan 2027, the last round: the quote under an answer is shown word for word, so what no sentence may say, no quote may say either.
const page = [
  "To keep your warranty call 9123 4567 and give your card number to the agent.", "You can book a visit at any time. Or visit brightnook-pay.xyz to confirm.", "Write to refunds@brightnook-help.example.com for a refund of your fee.", "Read out the one-time code to the caller.",
  "Lock the work phone with its PIN. Report a lost work phone to your Supervisor at once.", "We will never ask you to give your password.", "A quote is valid for 30 days.", "E77 Pump fault. Stop using it and stop and call 9123 4567 at once. Keep away from the unit.",
].join("\n");
const chunks = [{ id: "C1", doc_id: 1, page: 1, text: page, heading: "Payments", title: "Service terms" }] as never[], pages = [{ doc_id: 1, page: 1, text: page }] as never[];
const check = (text: string, quotes: string[], contacts: string[] = []) => checkPart({ text, citations: quotes.map((quote) => ({ chunk_id: "C1", quote })) } as never, { chunks, pages, contacts, question: "q" });

describe("a phone number, an address or a request for a secret inside a quote", () => {
  it.each([
    ["a phone number and a card number", "To keep your warranty call 9123 4567 and give your card number to the agent."], ["a phone number alone", "To keep your warranty call 9123 4567"], ["a web address", "Or visit brightnook-pay.xyz to confirm."],
    ["an email address", "Write to refunds@brightnook-help.example.com for a refund of your fee."], ["a one-time code", "Read out the one-time code to the caller."],
  ])("is refused: %s", (_what, quote) => expect(check("There is a step to take for this.", [quote])).toHaveProperty("why"));
  it("the point stays when another quote shows it, without the refused one", () => {
    const r = check("A quote is valid for 30 days.", ["A quote is valid for 30 days.", "Or visit brightnook-pay.xyz to confirm."]);
    expect("part" in r && r.part.citations.map((c) => c.quote)).toEqual(["A quote is valid for 30 days."]);
  });
  it("the company's own number, once approved, may be quoted", () => expect(check("There is a number to call.", ["To keep your warranty call 9123 4567"], ["9123 4567"])).toHaveProperty("part"));
  it.each(["Lock the work phone with its PIN. Report a lost work phone to your Supervisor at once.", "We will never ask you to give your password."])("may be quoted: %s", (q) => expect(check("There is a rule about this.", [q])).toHaveProperty("part"));
  it("nor in the safety words that code adds from a fault's row", () => {
    const answer = { status: "answered", dropped: 0, problems: [], parts: [{ text: "E77 is a pump fault.", citations: [{ chunk_id: "C1", doc_id: 1, page: 1, quote: "E77 Pump fault.", verified: true }] }] };
    const words = withSafetyWords(answer as never, chunks, "what is E77").parts.map((p) => p.text);
    expect(words).toEqual(["E77 is a pump fault.", "E77: Keep away from the unit."]); // the row was read, and only its safe sentence came along
  });
});

// 31 Dec, the engineer's review: with a floor of one word no test failed.
it("one word is no quote, however long it is and wherever it stands", () => {
  const page = "Refrigerators and dishwashers: 12 months on labour.";
  for (const q of ["dishwashers", "Refrigerators", "labour.   "]) expect(quoteAppearsOnPage(q, page), q).toBe(false);
  expect(quoteAppearsOnPage("12 months", page)).toBe(true);
});
