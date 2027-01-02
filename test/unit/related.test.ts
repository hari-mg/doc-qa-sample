// D6: under "I couldn't find this", a page that has nothing to do with the question is worse than no page (the seniors' discount showed the staff handbook's page on notice and pay).
import { beforeAll, describe, expect, it } from "vitest";
import { createEmbedder, createInMemoryVectorStore } from "../../src/adapters/index.ts";
import { ingestFolder } from "../../src/ingest.ts";
import { related } from "../../src/retrieval.ts";

type Chunk = { id: string; doc_id: number; page: number; text: string };
let all: Chunk[];
beforeAll(async () => { all = (await ingestFolder("public/docs", { embedder: createEmbedder({ EMBED_PROVIDER: "fake" }), store: createInMemoryVectorStore() })).chunks as Chunk[]; });
const pages = (question: string, at: string[]) => related(question, all.filter((c) => at.includes(`${c.doc_id}:${c.page}`)), all).map((c) => `${c.doc_id}:${c.page}`);

describe("nearest pages have something to do with the question", () => {
  it("none of the pages the search brings for a seniors' discount says a word about it", () => expect(pages("Do you offer a seniors' discount?", ["7:1", "1:3", "10:2"])).toEqual([]));
  it("the manual's pages stay for a question that names its model", () => expect(new Set(pages("What is the energy efficiency rating of the DW-400?", ["8:1", "8:2", "8:4"]))).toEqual(new Set(["8:1", "8:2", "8:4"])));
  it("the company's name, which stands on every page, is no reason", () => expect(pages("Does Brightnook sponsor a football team?", ["7:1", "5:1"])).toEqual([]));
  it("a plural or another form of the word counts", () => expect(pages("extended warranties?", ["2:3"])).toContain("2:3"));
});
