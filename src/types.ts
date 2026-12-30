export type Status = "answered" | "not_in_documents" | "handoff";
/** What a visitor gets: the model's three, or "unchecked": it answered, but no point of its answer passed the checks. Never shown as "not in the documents" (review finding 23). */
export type ShownStatus = Status | "unchecked";
/** Why a question goes to a person; "other" when the model gives none. */
export type HandOffReason = "asked" | "danger" | "flood" | "complaint" | "booking" | "refund" | "other";
export type Chunk = { id: string; doc_id: number; page: number; heading: string; text: string;
  /** Whose words these are, from the list of documents (src/labels.ts): without it "within 30 days" reads as true for everyone (retest of 2026-12-30, row 30). */ title?: string; applies_to?: string; staff?: boolean;
  /** Holds the only row for the day of an old repair (src/labels.ts, `forTheCase`): always among the excerpts. */ needed?: boolean };
export type PageText = { doc_id: number; page: number; text: string };

/** What the answer model is asked to return (SPEC 3.1 step 5). */
export type ModelAnswer = { status: Status; parts: { text: string; citations: { chunk_id: string; quote: string }[] }[]; /** A search phrase for a fact the excerpts refer to but do not show (p4); absent when nothing is missing. */ missing?: string;
  /** The excerpts cover only some of what was asked (p5). */ partial?: boolean; /** Set by code: asked again for at most three parts, because the first reply was too long or too slow. */ short?: boolean; /** Why a person is needed, with a hand-off (p5). */ reason?: HandOffReason;
  /** The person asks for a business, not a home (p7): the page on that is then searched for. */ business?: boolean };

export type VerifiedCitation = { chunk_id: string; doc_id: number; page: number; quote: string; verified: true };
export type VerifiedAnswer = { status: ShownStatus; parts: { text: string; citations: VerifiedCitation[] }[]; dropped: number;
  /** One line for each dropped point: its text and what was wrong, for the one more try. */ problems: { text: string; why: string }[]; partial?: boolean; short?: boolean; reason?: HandOffReason };
