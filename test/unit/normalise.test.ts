import { describe, expect, it } from "vitest";
import { factsMatch, normalise, quoteOnPage } from "../../harness/normalise.ts";

describe("normalise (SPEC 7.2: numbers, units and dates)", () => {
  it.each([
    ["The fee is $ 89.", "$89"],
    ["The fee is 89 dollars", "$89"],
    ["That is 1,000 dollars", "$1000"],
    ["a 1,500 Neuron cap", "1500 neuron"],
    ["50 per cent of the fee", "50% of the fee"],
    ["50 % of the fee", "50% of the fee"],
    ["twelve months", "12 months"],
    ["a twelve-month warranty", "12 month warranty"],
    ["thirty days", "30 days"],
    ["5 to 10 business days", "5 to 10 business days"],
    ["it’s “free”", "it's \"free\""],
    ["Mon–Fri", "mon-fri"],
  ])("%s -> %s", (input, expected) => expect(normalise(input)).toContain(expected));

  it("leaves numbers inside other words alone", () => expect(normalise("Room 12B and one thing")).toContain("room 12b and one thing"));
});

describe("factsMatch", () => {
  it("passes when every pattern matches", () => expect(factsMatch(["12 months?", "24 months?"], "Labour is twelve months and parts are 24 months.").ok).toBe(true));
  it("lists the missing patterns", () => expect(factsMatch(["12 months?", "24 months?"], "Labour is 12 months.")).toEqual({ ok: false, missing: ["24 months?"] }));
  it("is case-insensitive", () => expect(factsMatch(["operations manager"], "The Operations Manager signs.").ok).toBe(true));
  it("does not let $89 match $890", () => expect(factsMatch(["\\$89(?![\\d,])"], "Extra unit $890").ok).toBe(false));
});

describe("quoteOnPage (the rule behind 'verified citation')", () => {
  const page = "A  Quote is valid for 30 days.\nFor any repair above $300 we need your approval.";
  it("ignores case and whitespace", () => expect(quoteOnPage("a quote is VALID for 30 days.", page)).toBe(true));
  it("fails when a word differs", () => expect(quoteOnPage("A quote is valid for 60 days.", page)).toBe(false));
  it("fails on an empty quote", () => expect(quoteOnPage("   ", page)).toBe(false));
});
