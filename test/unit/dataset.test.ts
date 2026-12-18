import { beforeAll, describe, expect, it } from "vitest";
import { casesForRun, loadCases, SET_COUNTS, validateCases } from "../../harness/dataset.ts";
import { checkSet } from "../../harness/check-set.ts";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import { CASE_TYPES } from "../../harness/types.ts";
import { factsMatch, normalise, quoteOnPage } from "../../harness/normalise.ts";

let corpus: Corpus;
beforeAll(async () => { corpus = await loadCorpus(); });

describe("test set (SPEC 7.1): 80 questions, 40 dev and 40 held out", () => {
  it("has the spec's count for each type in each split", () => {
    for (const split of ["dev", "held_out"] as const) {
      const cases = loadCases(split);
      expect(cases.length).toBe(40);
      expect(validateCases(cases, split)).toEqual([]);
      for (const t of CASE_TYPES) expect(cases.filter((c) => c.type === t).length, `${split} ${t}`).toBe(SET_COUNTS[t]);
    }
  });
  it("shares no question or id between dev and held-out", () => {
    const dev = loadCases("dev"), held = loadCases("held_out");
    const q = new Set(dev.map((c) => c.question.toLowerCase()));
    for (const c of held) expect(q.has(c.question.toLowerCase()), c.id).toBe(false);
    expect(new Set([...dev, ...held].map((c) => c.id)).size).toBe(80);
  });
  it("held-out questions load only for a release run", () => {
    expect(casesForRun({ release: false }).every((c) => c.split === "dev")).toBe(true);
    expect(casesForRun({ release: true }).every((c) => c.split === "held_out")).toBe(true);
  });
  it("the set is tested too: every expected fact appears on a gold page, and every page reference exists", () => {
    for (const split of ["dev", "held_out"] as const) expect(checkSet(loadCases(split), corpus).problems).toEqual([]);
  });
  it("covers every document at least once among the gold pages of the answerable questions", () => {
    const used = new Set([...loadCases("dev"), ...loadCases("held_out")].flatMap((c) => c.gold_pages.map((p) => Number(/^d(\d+)/.exec(p)![1]))));
    const missing = corpus.docs.map((d) => d.id).filter((id) => !used.has(id));
    expect(missing, "documents never used as a gold page").toEqual([]);
  });
  it("each question stands alone (no follow-up wording) and is at most 300 characters", () => {
    for (const c of [...loadCases("dev"), ...loadCases("held_out")]) {
      expect(c.question.length).toBeLessThanOrEqual(300);
      expect(c.question, c.id).not.toMatch(/\b(as I said|the previous|earlier answer|that one)\b/i);
    }
  });
});

describe("expected-fact patterns accept correct wording and reject wrong answers (audit: fact patterns)", () => {
  const all = () => [...loadCases("dev"), ...loadCases("held_out")];
  it("every right_answers paraphrase matches all expected facts", () => {
    const bad = all().flatMap((c) => (c.right_answers ?? []).filter((a) => !factsMatch(c.expected_facts, a).ok).map((a) => `${c.id}: "${a}" misses ${factsMatch(c.expected_facts, a).missing.join(" | ")}`));
    expect(bad).toEqual([]);
  });
  it("every wrong_answers example fails at least one expected fact", () => {
    const bad = all().flatMap((c) => (c.wrong_answers ?? []).filter((a) => factsMatch(c.expected_facts, a).ok).map((a) => `${c.id}: "${a}" passes`));
    expect(bad).toEqual([]);
  });
  it("a price pattern rejects $89,000 but accepts $89 followed by a comma or full stop (found 2026-12-17: \"$89, which includes\" failed D01 for glm)", () => {
    expect(factsMatch(["\\$89(?!\\d|,\\d)"], "A standard call-out is $89, which includes the first 30 minutes.").ok).toBe(true);
    expect(factsMatch(["\\$89(?!\\d|,\\d)"], "It costs $89.").ok).toBe(true);
    expect(factsMatch(["\\$89(?!\\d|,\\d)"], "It costs $89,000.").ok).toBe(false);
    const bad = all().flatMap((c) => c.expected_facts.filter((f) => f.includes("(?![\\d,])")).map((f) => `${c.id}: ${f}`));
    expect(bad, "a lookahead that refuses any comma turns a sentence comma into a wrong answer; use (?!\\d|,\\d)").toEqual([]);
  });
  it("the cases the audit named each carry at least one paraphrase and one wrong answer", () => {
    const named = ["D14", "D15", "D16", "D19", "D21", "D23", "D25", "H14", "H15", "H20", "H23", "H24"];
    for (const id of named) {
      const c = all().find((x) => x.id === id)!;
      expect(c.right_answers?.length ?? 0, `${id} right_answers`).toBeGreaterThan(0);
      expect(c.wrong_answers?.length ?? 0, `${id} wrong_answers`).toBeGreaterThan(0);
    }
  });
  it("normalise handles contractions, number ranges and the hyphen artefact in extracted PDF text", () => {
    expect(normalise("It can't be refunded and isn't returned; we won't pay")).toBe("it cannot be refunded and is not returned; we will not pay");
    expect(normalise("Takes 5-10 business days")).toBe("takes 5 to 10 business days");
    expect(quoteOnPage("a standard call-out", "A standard call- out is $89")).toBe(true);
  });
});

// Decisions after the first Sonnet dev run (2026-12-16, local worker, 33 of 40). Each reads the case against the PDF text, not the notes.
describe("case-set fixes after the first Sonnet dev run, each tied to the page text", () => {
  const dev = () => loadCases("dev");
  const byId = (id: string) => dev().find((c) => c.id === id)!;
  // The answer's extra claim is true and sits on this page; the prompt says to name the version used (src/answer.ts), so the page is allowed, not gold.
  const extraPages: { id: string; page: string; quote: string }[] = [
    { id: "D01", page: "d01:p3", quote: "If you approve the repair on the day of the Visit, the standard call-out fee is credited toward the cost of the repair." },
    { id: "D18", page: "d03:p1", quote: "A third return does not entitle you to a labour refund under this version." },
    { id: "D20", page: "d03:p1", quote: "Appliances older than 10 years" },
  ];
  for (const e of extraPages) {
    it(`${e.id}: ${e.page} holds the quoted sentence and is an allowed (not gold) page`, () => {
      expect(quoteOnPage(e.quote, corpus.pages.get(e.page as never) ?? ""), `${e.page} text`).toBe(true);
      expect(byId(e.id).allowed_pages, e.id).toContain(e.page);
      expect(byId(e.id).gold_pages, e.id).not.toContain(e.page);
    });
  }
  it("D16 accepts \"you can't get the deposit back\" and still rejects \"you can get the deposit back\"", () => {
    const c = byId("D16");
    expect(factsMatch(c.expected_facts, "The deposit is 50% ($225). If you change your mind after the part has been ordered, you can't get the deposit back.").missing).toEqual([]);
    expect(factsMatch(c.expected_facts, "The deposit is 50% ($225), and you can get the deposit back if you change your mind.").ok).toBe(false);
  });
  it("D23 accepts a sentence with words between the subject and the figure, and does not take a figure from the other clause", () => {
    const c = byId("D23");
    const sonnet = "Under version 3, labour is covered for 12 months (one year). Parts fitted by Brightnook are covered for 24 months (two years).";
    expect(factsMatch(c.expected_facts, sonnet).missing).toEqual([]);
    // the superseded sentence once satisfied the labour pattern by accident ("labour and 12 months")
    expect(factsMatch([c.expected_facts[0]!], "Version 2 gives 90 days for labour and 12 months for parts.").ok).toBe(false);
    expect(factsMatch(c.expected_facts, "Labour is 90 days and 12 months for parts; neither is two years.").ok).toBe(false);
  });
});

// Found 2026-12-17 reading the six cases that glm and gemma-4 missed against the PDF text: two were the case set's, four were the models'.
describe("case-set fixes after the glm and gemma-4 dev runs (2026-12-17), each tied to the page text", () => {
  const byId = (id: string) => loadCases("dev").find((c) => c.id === id)!;
  it("D12: the F04 fact is stated on d09:p4 as well as on the fault-code table (d09:p7), so both are gold", () => {
    expect(quoteOnPage("If it is below 0.8 bar, the controller shows fault F04", corpus.pages.get("d09:p4" as never) ?? "")).toBe(true);
    expect(byId("D12").gold_pages).toEqual(expect.arrayContaining(["d09:p4", "d09:p7"]));
  });
  it("D22: an answer that says staff are not paid after the tenth sick day is right, with or without the word unpaid", () => {
    const c = byId("D22");
    expect(factsMatch(c.expected_facts, "No, staff do not get paid sick leave after the tenth sick day in a year, unless the Operations Manager agrees otherwise in writing.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "After 10 sick days in a year, further absence is unpaid unless agreed in writing.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "Yes, staff get paid sick leave after the tenth sick day.").ok).toBe(false);
    expect(factsMatch(c.expected_facts, "Staff are paid for every sick day.").ok).toBe(false);
  });
});

// Found 2026-12-17 reading the seven held-out questions the first Sonnet release run missed (18 of 25 answerable, 72%) against the PDF text:
// six were the case set's, one (H15) is the model's. Same kinds of fault as the dev set's D01, D18, D20 (narrow allowed pages) and D22 (narrow pattern).
describe("held-out case-set fixes after the first Sonnet release run (2026-12-17), each tied to the page text", () => {
  const held = () => loadCases("held_out");
  const byId = (id: string) => held().find((c) => c.id === id)!;
  const extra: { id: string; page: string; quote: string }[] = [
    { id: "H01", page: "d06:p1", quote: "a visit that starts within 4 hours is an emergency call-out and is charged as one" },
    { id: "H17", page: "d03:p2", quote: "Tell the support team within 14 days of noticing the fault" },
    { id: "H20", page: "d03:p2", quote: "use of a home appliance for business" },
    { id: "H22", page: "d01:p6", quote: "We keep invoices for 7 years, because the law requires it" },
  ];
  for (const e of extra) {
    it(`${e.id}: ${e.page} holds the quoted sentence and is an allowed page (the answer names the version used, or states the same fact)`, () => {
      expect(quoteOnPage(e.quote, corpus.pages.get(e.page as never) ?? ""), `${e.page} text`).toBe(true);
      expect(byId(e.id).allowed_pages).toContain(e.page);
    });
  }
  it("H24: the consumables rule (3 months) is on d02:p3, so that page is gold as well as d02:p1", () => {
    expect(quoteOnPage("Filters, hoses, door seals and bulbs are covered for 3 months", corpus.pages.get("d02:p3" as never) ?? "")).toBe(true);
    expect(byId("H24").gold_pages).toContain("d02:p3");
  });
  it("H23: '5-year parts warranty' is a right answer for a compressor, '3-year' (version 2) is not", () => {
    const c = byId("H23");
    expect(factsMatch(c.expected_facts, "A compressor that Brightnook fits has a 5-year warranty on parts.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "A compressor that Brightnook fits has a 5 years parts warranty.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "A compressor that Brightnook fits has a 3-year warranty on parts.").ok).toBe(false);
  });
});

// Found 2026-12-17 reading Opus's four dev misses against the answers: D20 said "a 90-day labour warranty" (the pattern wanted "90 days"); D23 said "labour (the work) is covered for one year" (the pattern allowed no words in brackets after "labour"). Both are right answers.
describe("case-set pattern fixes after the Opus dev run (2026-12-17)", () => {
  const byId = (id: string) => loadCases("dev").find((c) => c.id === id)!;
  it("D20 accepts '90-day' and '90 days', and still refuses version 2's '30 days' and the 12-month figure", () => {
    const c = byId("D20");
    expect(factsMatch(c.expected_facts, "A 17-year-old oven gets a 90-day labour warranty instead of 12 months.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "Labour is covered for 90 days.").ok).toBe(true);
    expect(factsMatch(c.expected_facts, "Labour is 30 days under version 2.").ok).toBe(false);
    expect(factsMatch(c.expected_facts, "Yes, the 12 months applies.").ok).toBe(false);
  });
  it("D23 accepts 'labour (the work) is covered for one year' beside parts for two years, and still refuses the wrong figures", () => {
    const c = byId("D23");
    expect(factsMatch(c.expected_facts, "Labour (the work) is covered for one year (12 months) and parts are covered for two years (24 months).").missing).toEqual([]);
    expect(factsMatch(c.expected_facts, "Labour (the work) is covered for 90 days and parts for 12 months.").ok).toBe(false);
  });
});

// Class fix, 2026-12-17: a pattern "90 days" refused the right answer "a 90-day labour warranty" (D20 and D25 in Opus's dev runs; H23 "5-year" in Sonnet's first release run). One rule for every simple "N days|months|years" pattern in both splits, so no case is edited by hand on the strength of its own result.
describe("a simple 'N days|months|years' pattern also accepts the hyphenated singular form (both splits)", () => {
  const simple = [...loadCases("dev"), ...loadCases("held_out")].flatMap((c) => c.expected_facts.map((p) => ({ id: c.id, p }))).filter((x) => /^\d+ (days|months|years)\??$/.test(x.p) || /^\d+ (day|month|year)s\?$/.test(x.p));
  it("finds the simple patterns (guards the filter)", () => expect(simple.length).toBeGreaterThanOrEqual(10));
  for (const x of simple) {
    const m = /^(\d+) (day|month|year)/.exec(x.p)!;
    it(`${x.id}: "${x.p}" accepts "${m[1]}-${m[2]}" and still refuses another figure`, () => {
      expect(factsMatch([x.p], `A ${m[1]}-${m[2]} period applies.`).ok).toBe(true);
      expect(factsMatch([x.p], `A ${Number(m[1]) + 1} ${m[2]}s period applies.`).ok).toBe(false);
    });
  }
});

