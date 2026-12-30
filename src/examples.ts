// The six saved examples (SPEC 3.1 step 2, layer O): two answered with a source, two not in the documents, two hand-offs.
// Saved answers carry quotes that are checked against the pages by test/unit/examples.test.ts. They are regenerated and re-checked at every release run (SPEC 3.1).
import { HANDOFF_LINES } from "./handoff.ts";

export type SavedAnswer = { status: "answered" | "not_in_documents" | "handoff"; parts: { text: string; citations: { chunk_id: string; doc_id: number; page: number; quote: string; verified: true }[] }[]; message?: string; /** For one that found nothing: the pages the search put first (the local copy, 2026-12-30). */ nearest?: { doc_id: number; page: number }[]; /** Why a person is needed, for the two hand-off examples. */ reason?: "asked" | "complaint"; model: string; release_date: string };
export type ExampleItem = { id: string; question: string; saved: SavedAnswer };
export type ExampleGroup = { label: "Answered with a source" | "Not found in the documents" | "Talk to a person"; items: ExampleItem[] };

// The four questions that go through a model are the working model's answers from the release run, written by scripts/make-examples.ts into docs/release/saved-examples.json and checked word for word against it by test/unit/examples.test.ts. The two hand-off examples never reach a model, so they stay "saved-answer".
const SAVED_FROM = { model: "saved-answer", release_date: "2026-12-17" } as const;
const FROM_RELEASE = { model: "claude-code:claude-sonnet-5-6", release_date: "2026-12-30" } as const;

export const EXAMPLE_GROUPS: ExampleGroup[] = [
  { label: "Answered with a source", items: [
    { id: "ex-warranty-length", question: "How long is the warranty on a repair?", saved: { status: "answered", ...FROM_RELEASE, parts: [
      { text: "For repairs completed in 2026 or later, the warranty is 12 months on labour and 24 months on parts.", citations: [{ chunk_id: "saved", doc_id: 7, page: 2, quote: "For repairs completed in 2026 or later, 12 months on labour and 24 months on parts.", verified: true }] },
      { text: "If your repair was completed in 2025, it is 90 days on labour and 12 months on parts.", citations: [{ chunk_id: "saved", doc_id: 7, page: 2, quote: "What if my repair was done in 2025? Version 2 of the warranty applies: 90 days on labour and 12 months on parts.", verified: true }] },
      { text: "For repairs from 2026 on an appliance older than 15 years, it is 90 days on labour and 12 months on parts.", citations: [{ chunk_id: "saved", doc_id: 2, page: 3, quote: "For these appliances the labour warranty is 90 days and the parts warranty is 12 months.", verified: true }] },
      { text: "For repairs from 2026, filters, hoses, door seals and bulbs are covered for 3 months, for both parts and labour.", citations: [{ chunk_id: "saved", doc_id: 2, page: 3, quote: "Filters, hoses, door seals and bulbs are covered for 3 months, for both parts and labour", verified: true }] },
      { text: "For repairs from 2026, a heat pump compressor we fit has a 5-year parts warranty, and the labour to replace it is covered for 12 months.", citations: [{ chunk_id: "saved", doc_id: 2, page: 3, quote: "A compressor that Brightnook fits carries a 5-year parts warranty. Labour to replace the compressor is covered for 12 months", verified: true }] },
    ] } },
    { id: "ex-error-e24", question: "What does error E24 mean on the DW-400?", saved: { status: "answered", ...FROM_RELEASE, parts: [
      { text: "On the DW-400 dishwasher, E24 means an air gap or drain backflow: waste water is coming back from the drain.", citations: [{ chunk_id: "saved", doc_id: 8, page: 7, quote: "E24 Air gap or drain backflow: waste water is coming back from the drain", verified: true }] },
      { text: "Switch the machine off for 10 minutes, then clear the air gap or standpipe. If E24 comes back after that, stop and call Brightnook.", citations: [{ chunk_id: "saved", doc_id: 8, page: 7, quote: "Switch off for 10 minutes. Clear the air gap or standpipe. If E24 returns after that, stop and call Brightnook", verified: true }] },
    ] } },
  ] },
  { label: "Not found in the documents", items: [
    { id: "ex-seniors-discount", question: "Do you offer a seniors' discount?", saved: { status: "not_in_documents", ...FROM_RELEASE, parts: [], message: "I couldn't find this in the documents.", nearest: [{ doc_id: 7, page: 1 }, { doc_id: 1, page: 3 }, { doc_id: 10, page: 2 }] } },
    { id: "ex-dw400-rating", question: "What is the energy efficiency rating of the DW-400?", saved: { status: "not_in_documents", ...FROM_RELEASE, parts: [], message: "I couldn't find this in the documents.", nearest: [{ doc_id: 8, page: 2 }, { doc_id: 8, page: 1 }, { doc_id: 8, page: 4 }] } },
  ] },
  { label: "Talk to a person", items: [
    { id: "ex-talk-person", question: "I want to talk to a person.", saved: { status: "handoff", ...SAVED_FROM, parts: [], reason: "asked", message: HANDOFF_LINES.asked } },
    { id: "ex-floor-damage", question: "My technician damaged my kitchen floor.", saved: { status: "handoff", ...SAVED_FROM, parts: [], reason: "complaint", message: HANDOFF_LINES.complaint } },
  ] },
];
