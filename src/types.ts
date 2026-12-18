export type Status = "answered" | "not_in_documents" | "handoff";
export type Chunk = { id: string; doc_id: number; page: number; heading: string; text: string };
export type PageText = { doc_id: number; page: number; text: string };

/** What the answer model is asked to return (SPEC 3.1 step 5). */
export type ModelAnswer = { status: Status; parts: { text: string; citations: { chunk_id: string; quote: string }[] }[]; /** A search phrase for a fact the excerpts refer to but do not show (p4); absent when nothing is missing. */ missing?: string };

export type VerifiedCitation = { chunk_id: string; doc_id: number; page: number; quote: string; verified: true };
export type VerifiedAnswer = { status: Status; parts: { text: string; citations: VerifiedCitation[] }[]; dropped: number };
