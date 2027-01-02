import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { labelled, labelOf, type DocumentInfo } from "../../src/labels.ts";
import type { Chunk } from "../../src/types.ts";

// Retest rows 30 and 31 (2026-12-30): a real quote for another case. Every passage names its document and its case, so the model can pick the version that fits.
const documents = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as DocumentInfo[];
const chunks: Chunk[] = documents.map((d) => ({ id: `C${d.id}`, doc_id: d.id, page: 1, heading: "", text: "words" }));
const OLD = 3;

describe("the first line of a passage", () => {
  const label = (id: number) => labelOf(labelled(chunks, documents).find((c) => c.doc_id === id)!);
  it("names the document, the page and the case", () => {
    expect(label(OLD)).toMatch(/version 2.*, page 1\. Only for: repairs completed from 1 January 2025 to 31 December 2025\.$/);
    expect(label(8)).toMatch(/Only for: the DW-400 dishwasher\.$/);
    expect(label(13)).toMatch(/Written for staff\.$/);
  });
  it("is empty for a document that is not on the list", () => expect(labelOf(chunks[0]!)).toBe(""));
});

it("the corpus source says the same cases as the list the page serves, so building the documents again cannot lose them", () => {
  for (const d of documents.filter((x) => x.applies_to)) {
    const file = readFileSync(`corpus/src/${String(d.id).padStart(2, "0")}-${(d as unknown as { slug: string }).slug}.md`, "utf8");
    for (const k of ["applies_to", "applies_from", "applies_until"] as const) if (d[k]) expect(file).toContain(`\n${k}: ${d[k]}\n`);
  }
});

it("each passage knows the other version of its document, whichever of the two it is", () => {
  const docs = [{ id: 2, title: "New", superseded_by: null }, { id: 3, title: "Old", superseded_by: 2 }, { id: 5, title: "Prices", superseded_by: null }];
  const got = labelled([2, 3, 5].map((d) => ({ id: `C${d}`, doc_id: d, page: 1, heading: "", text: "x" })), docs);
  expect(got.map((c) => c.other_versions)).toEqual([[3], [2], undefined]);
});
