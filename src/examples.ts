// The six saved examples (SPEC 3.1 step 2, layer O): two answered with a source, two not in the documents, two hand-offs.
// Saved answers carry quotes that are checked against the pages by test/unit/examples.test.ts. They are regenerated and re-checked at every release run (SPEC 3.1).
import { HANDOFF_LINES } from "./handoff.ts";

export type SavedAnswer = { status: "answered" | "not_in_documents" | "handoff"; parts: { text: string; citations: { chunk_id: string; doc_id: number; page: number; quote: string; verified: true }[] }[]; message?: string; /** For one that found nothing: the pages the search put first (the local copy, 2026-12-30). */ nearest?: { doc_id: number; page: number }[]; /** Why a person is needed, for the two hand-off examples. */ reason?: "asked" | "complaint"; model: string; release_date: string };
export type ExampleItem = { id: string; question: string; saved: SavedAnswer };
export type ExampleGroup = { label: "Answered with a source" | "Not found in the documents" | "Talk to a person"; items: ExampleItem[] };

// The four questions that go through a model are the working model's answers from the release run, written by scripts/make-examples.ts into docs/release/saved-examples.json and checked word for word against it by test/unit/examples.test.ts. The two hand-off examples never reach a model, so they stay "saved-answer".
const SAVED_FROM = { model: "saved-answer", release_date: "2026-12-17" } as const;
const FROM_RELEASE = { model: "claude-code:sonnet", release_date: "2026-12-17" } as const;

export const EXAMPLE_GROUPS: ExampleGroup[] = [
  { label: "Answered with a source", items: [
    { id: "ex-warranty-length", question: "How long is the warranty on a repair?", saved: { status: "answered", ...FROM_RELEASE, parts: [
      { text: "For repairs completed on or after 1 January 2026 (the current version 3 policy), the warranty is 12 months on labour and 24 months on parts, counted from the date the repair is completed.", citations: [{ chunk_id: "saved", doc_id: 2, page: 1, quote: "Labour (our work) 12 months From the date the repair is completed", verified: true }, { chunk_id: "saved", doc_id: 2, page: 1, quote: "Parts fitted by Brightnook 24 months From the date the repair is completed", verified: true }] },
      { text: "If your repair was completed in 2025, version 2 applies instead: 90 days on labour and 12 months on parts.", citations: [{ chunk_id: "saved", doc_id: 2, page: 2, quote: "Version 2 of this policy gave 90 days for labour and 12 months for parts.", verified: true }] },
      { text: "Shorter warranties apply in some cases: appliances older than 15 years get 90 days on labour and 12 months on parts, and consumables such as filters, hoses, door seals and bulbs get 3 months.", citations: [{ chunk_id: "saved", doc_id: 2, page: 3, quote: "the labour warranty is 90 days and the parts warranty is 12 months", verified: true }, { chunk_id: "saved", doc_id: 2, page: 3, quote: "Filters, hoses, door seals and bulbs are covered for 3 months", verified: true }] },
      { text: "Heat pump compressors fitted by Brightnook have a longer 5-year parts warranty.", citations: [{ chunk_id: "saved", doc_id: 2, page: 3, quote: "A compressor that Brightnook fits carries a 5-year parts warranty.", verified: true }] },
    ] } },
    { id: "ex-error-e24", question: "What does error E24 mean on the DW-400?", saved: { status: "answered", ...FROM_RELEASE, parts: [
      { text: "E24 means there is an air gap or drain backflow problem: waste water is coming back from the drain.", citations: [{ chunk_id: "saved", doc_id: 8, page: 7, quote: "E24 Air gap or drain backflow: waste water is coming back from the drain", verified: true }] },
      { text: "What to do: switch the machine off for 10 minutes and clear the air gap or standpipe. If E24 returns after that, stop using it and call Brightnook.", citations: [{ chunk_id: "saved", doc_id: 8, page: 7, quote: "Switch off for 10 minutes. Clear the air gap or standpipe. If E24 returns after that, stop and call Brightnook", verified: true }] },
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
