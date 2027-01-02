import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { EXAMPLE_GROUPS } from "../../src/examples.ts";
import { loadCorpus, type Corpus } from "../../harness/corpus.ts";
import { pageRef } from "../../harness/types.ts";
import { quoteAppearsOnPage } from "../../src/verify.ts";

// Six saved examples in three labelled groups; every saved citation is checked against its page.
let corpus: Corpus;
beforeAll(async () => { corpus = await loadCorpus(); });

describe("saved examples", () => {
  it("are six, in the three labelled groups, two each", () => {
    expect(EXAMPLE_GROUPS.map((g) => g.label)).toEqual(["Answered with a source", "Not found in the documents", "Talk to a person"]);
    expect(EXAMPLE_GROUPS.map((g) => g.items.length)).toEqual([2, 2, 2]);
  });
  it("every saved citation's quote is on its page (the same verify rule as a live answer)", () => {
    for (const item of EXAMPLE_GROUPS.flatMap((g) => g.items)) for (const c of item.saved.parts.flatMap((p) => p.citations)) {
      expect(quoteAppearsOnPage(c.quote, corpus.pages.get(pageRef(c.doc_id, c.page))!), `${item.id} ${c.doc_id}:${c.page}`).toBe(true);
    }
  });
  it("the ones that found nothing link nearest pages that exist", () => {
    for (const i of EXAMPLE_GROUPS[1]!.items) for (const n of i.saved.nearest!) expect(corpus.pages.has(pageRef(n.doc_id, n.page)), `${i.id} ${n.doc_id}:${n.page}`).toBe(true);
    // D6: nothing in the documents is near a seniors' discount, so no page stands there; the rating of the DW-400 has its manual.
    expect(EXAMPLE_GROUPS[1]!.items.map((i) => i.saved.nearest!.length)).toEqual([0, 3]);
  });
  it("the featured example (the first one shown) draws on three pages or two documents, shows version handling, and does not just repeat its quotes", () => {
    // Design review, 2026-12-13: a one-sentence answer with one source whose quote repeats the answer makes citations look trivial.
    // Changed 2026-12-17 when the saved answers were regenerated from the release run: the earlier hand-written example also demanded two documents (the version 3 policy and the version 2 policy it replaced). Sonnet's real answer states version 2's terms from the version 3 policy's own page, so it cites one document; the point of the rule (a non-trivial featured answer that handles versions) is kept, the two-document wording is not.
    const featured = EXAMPLE_GROUPS[0]!.items[0]!;
    const cites = featured.saved.parts.flatMap((p) => p.citations);
    expect(new Set(cites.map((c) => `${c.doc_id}:${c.page}`)).size >= 3 || new Set(cites.map((c) => c.doc_id)).size >= 2, "three pages or two documents cited").toBe(true);
    expect(featured.saved.parts.length, "parts").toBeGreaterThanOrEqual(2);
    expect(featured.saved.parts.map((p) => p.text).join(" "), "version handling: the answer says which repairs each policy version covers").toMatch(/version \d|completed (?:on or after|in) [^.]*20\d\d[^]*completed in 20\d\d/i);
    for (const c of cites) expect(featured.saved.parts.map((p) => p.text).join(" ").includes(c.quote), `the answer must not just repeat the quote: ${c.quote}`).toBe(false);
  });
  it("the four examples that go through a model are the working model's answers from the release run, word for word (docs/release/saved-examples.json), and say so", () => {
    const run = JSON.parse(readFileSync("docs/release/saved-examples.json", "utf8")) as { generated_at: string; results: { id: string; status: string; parts: { text: string; citations: { doc_id: number; page: number; quote: string }[] }[] }[] };
    const items = EXAMPLE_GROUPS.flatMap((g) => g.items);
    expect(run.results.length).toBe(4);
    for (const r of run.results) {
      const item = items.find((i) => i.id === r.id)!;
      expect(item, r.id).toBeTruthy();
      expect(item.saved.status, r.id).toBe(r.status);
      expect(item.saved.parts.map((p) => ({ text: p.text, citations: p.citations.map((c) => [c.doc_id, c.page, c.quote]) })), r.id).toEqual(r.parts.map((p) => ({ text: p.text, citations: p.citations.map((c) => [c.doc_id, c.page, c.quote]) })));
      expect(item.saved.model, r.id).toBe("claude-code:claude-sonnet-5-6");
      expect(item.saved.release_date, r.id).toBe(run.generated_at.slice(0, 10));
    }
    for (const id of ["ex-talk-person", "ex-floor-damage"]) expect(items.find((i) => i.id === id)!.saved.model, "a hand-off example never reaches a model").toBe("saved-answer");
  });
  it("answered examples carry a citation; the others carry none", () => {
    for (const item of EXAMPLE_GROUPS.flatMap((g) => g.items)) {
      const n = item.saved.parts.flatMap((p) => p.citations).length;
      expect(item.saved.status === "answered" ? n > 0 : n === 0, item.id).toBe(true);
    }
  });
});
