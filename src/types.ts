export type Status = "answered" | "not_in_documents" | "handoff";
/** What a visitor gets: the model's three, or "unchecked": it answered, but no point of its answer passed the checks. Never shown as "not in the documents" (review finding 23). */
export type ShownStatus = Status | "unchecked";
/** Why a question goes to a person; "other" when the model gives none. "breaker" also stands beside an ordinary answer: an appliance that trips the electrics is a danger the documents may answer. */
export type HandOffReason = "asked" | "danger" | "flood" | "hazard" | "swallowed" | "breaker" | "complaint" | "booking" | "refund" | "other";
export type Chunk = { id: string; doc_id: number; page: number; heading: string; text: string;
  /** Whose words these are, from the list of documents (src/labels.ts): without it "within 30 days" reads as true for everyone (retest of 2026-12-30, row 30). */ title?: string; applies_to?: string; staff?: boolean; /** The documents that hold another version of the same rules. */ other_versions?: number[]; };
export type PageText = { doc_id: number; page: number; text: string };

/** What the answer model is asked to return. */
export type ModelAnswer = { status: Status; parts: { text: string; citations: { chunk_id: string; quote: string }[]; /** What it worked out, one step each; code does every sum again (src/sums.ts). */ worked_out?: import("./sums.ts").Step[] }[]; /** A search phrase for a fact the excerpts refer to but do not show (p4); absent when nothing is missing. */ missing?: string;
  /** The excerpts cover only some of what was asked (p5). */ partial?: boolean; /** Set by code: asked again for at most three parts, because the first reply was too long or too slow. */ short?: boolean; /** Why a person is needed, with a hand-off (p5). */ reason?: HandOffReason };

export type VerifiedCitation = { chunk_id: string; doc_id: number; page: number; quote: string; verified: true };
export type VerifiedPart = { text: string; citations: VerifiedCitation[]; /** Each sum behind it, done again by code: "50% of $119 = $59.50". */ sums?: string[] };
export type VerifiedAnswer = { status: ShownStatus; parts: VerifiedPart[]; dropped: number;
  /** One line for each dropped point: its text and what was wrong, for the one more try. */ problems: { text: string; why: string }[]; partial?: boolean; short?: boolean; reason?: HandOffReason; /** The answer itself failed its check twice and is not among the points: what kind of thing it was. The visitor is told before anything else. */ lost?: Lost; /** What each other dropped point was about, for the line that says what is missing. */ left?: Left[] };
/** A point that was left out: what it worked out, or else the page it was about. */
export type Left = { what?: Lost; doc_id?: number; page?: number };
export type Lost = "amount" | "date" | "length" | "figure" | "main";
