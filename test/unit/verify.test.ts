import { describe, expect, it } from "vitest";
import { quoteAppearsOnPage, verifyAnswer } from "../../src/verify.ts";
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
    expect(r.status).toBe("not_in_documents");
    expect(r.parts).toEqual([]);
  });
  it("drops a citation to a chunk id that was never retrieved", () => {
    expect(verifyAnswer(answer([{ text: "x", citations: [{ chunk_id: "C99", quote: "12 months" }] }]), chunks, pages).status).toBe("not_in_documents");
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
  it("turns 'answered' with nothing verified into 'not_in_documents' (Copilot Studio's rule: no citation, no answer)", () => {
    expect(verifyAnswer(answer([{ text: "Sure!", citations: [] }]), chunks, pages)).toMatchObject({ status: "not_in_documents", parts: [] });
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
      expect(verifyAnswer(answer([{ text: "Every repair has a lifetime guarantee.", citations: [{ chunk_id: "C1", quote: q }] }]), chunks, pages).status, q).toBe("not_in_documents");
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
