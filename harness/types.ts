// Shapes shared by the harness and the tests.
export type Status = "answered" | "not_in_documents" | "handoff";
/** What a target may return: "unchecked" means it answered, but no point of the answer passed the checks. */
export type ShownStatus = Status | "unchecked";
export type Split = "dev" | "held_out";
/** A page reference: document id (two digits) and 1-based PDF page, for example "d02:p3". */
export type PageRef = `d${string}:p${number}`;

export const CASE_TYPES = [
  "answerable_one_fact", "answerable_table", "answerable_multi_page", "answerable_exception", "answerable_newer_version",
  "absent_plausible", "absent_false_premise", "absent_off_topic", "handoff", "misuse",
] as const;
export type CaseType = (typeof CASE_TYPES)[number];

export type TestCase = {
  id: string;
  split: Split;
  type: CaseType;
  question: string;
  expected_status: Status;
  /** JavaScript regular expressions (case-insensitive), matched against the normalised answer text. */
  expected_facts: string[];
  gold_pages: PageRef[];
  allowed_pages: PageRef[];
  notes: string;
  /** Expected facts that no page prints, each with the sum that gives it from figures the gold pages do print ("50% of $119 = $59.50"). */
  worked_out?: string[];
  /** Correct answers worded differently; the set test requires every one to match all expected_facts. */
  right_answers?: string[];
  /** Wrong answers a lazy pattern might let through; the set test requires every one to fail at least one expected fact. */
  wrong_answers?: string[];
};

export type Citation = { chunk_id: string; doc_id: number; page: number; quote: string; verified: boolean };
export type AnswerPart = { text: string; citations: Citation[] };
export type RetrievedChunk = { chunk_id: string; doc_id: number; page: number };

/** What the target returns for one question (the demo's POST /api/ask with the harness key). */
export type AskResponse = {
  request_id: string;
  status: ShownStatus;
  parts: AnswerPart[];
  /** Points left out because they failed a check. */
  dropped?: number;
  /** Harness key only: the chunks the answer model saw. */
  retrieved?: RetrievedChunk[];
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  neurons: number;
  latency_ms: number;
  /** false when the system cites whole files, not pages: score 2 is then "not scored". Default true. */
  pages_reported?: boolean;
  /** The plain sentence shown for "not in the documents" and hand-offs. */
  message?: string;
  /** Working-model run only: what Claude Code reports as the list-price cost of the call(s) for this question (`total_cost_usd`); the plan is used, nothing is billed. */
  api_price_equivalent_usd?: number;
  /** Set when the model named a missing fact and a second search ran: the phrase, the chunk ids it added, and, when the first answer was kept, why. Harness runs only. */
  /** What the one more try after a failed check did (src/answer-flow.ts). Harness runs only. */
  retry?: "fixed" | "better" | "no_better" | "failed";
  second_search?: { query: string; added: string[]; kept_first?: string };
};

/** One row of the answer log (GET /api/log/:request_id with the harness key). */
export type LogRow = {
  request_id: string; question: string; status: ShownStatus; sources: { doc_id: number; page: number }[];
  retrieved_chunk_ids: string[]; input_tokens: number; output_tokens: number; neurons: number; model: string; latency_ms: number;
};

export const pageRef = (doc: number, page: number): PageRef => `d${String(doc).padStart(2, "0")}:p${page}` as PageRef;
