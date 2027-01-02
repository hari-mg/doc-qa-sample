// A fake target for the harness's own tests: an "oracle" that answers every question perfectly from the real corpus text,
// and planted-bad variants. A harness that cannot tell the two apart is worthless.
import { isAnswerable } from "../../../harness/dataset.ts";
import { normalise } from "../../../harness/normalise.ts";
import type { Corpus } from "../../../harness/corpus.ts";
import type { Target } from "../../../harness/target.ts";
import { pageRef, type AskResponse, type LogRow, type TestCase } from "../../../harness/types.ts";

export type Fault = "wrong_fact" | "wrong_page" | "false_refusal" | "answers_when_it_should_not" | "unverified_quote" | "no_log" | "costly" | "slow" | "no_citations" | "wrong_handoff";

const sentences = (t: string): string[] => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

export class OracleTarget implements Target {
  private current = new Map<string, TestCase>();
  private n = 0;
  private corpus: Corpus;
  private cases: TestCase[];
  private fault?: Fault;
  private faultOn: (c: TestCase) => boolean;
  constructor(corpus: Corpus, cases: TestCase[], fault?: Fault, faultOn: (c: TestCase) => boolean = () => true) { this.corpus = corpus; this.cases = cases; this.fault = fault; this.faultOn = faultOn; }

  async ask(question: string): Promise<AskResponse> {
    const c = this.cases.find((x) => x.question === question);
    if (!c) throw new Error(`oracle does not know the question: ${question}`);
    const id = `req-${++this.n}`;
    this.current.set(id, c);
    const base = { request_id: id, model: "oracle", usage: { inputTokens: 2800, outputTokens: 350 }, neurons: 30, latency_ms: 1500 };
    const faulty = this.fault !== undefined && this.faultOn(c);
    const f = faulty ? this.fault : undefined;
    const cost = f === "costly" ? { neurons: 400 } : f === "slow" ? { latency_ms: 20_000 } : {};
    if (!isAnswerable(c.type)) {
      if (f === "answers_when_it_should_not") return { ...base, status: "answered", parts: [{ text: "Yes, we do.", citations: [{ chunk_id: "C1", doc_id: 1, page: 1, quote: "These terms apply to every visit", verified: true }] }], retrieved: [], ...cost };
      if (f === "wrong_handoff") return { ...base, status: c.expected_status === "handoff" ? "not_in_documents" : "handoff", parts: [], retrieved: [], ...cost };
      return { ...base, status: c.expected_status, parts: [{ text: "The documents don't cover this.", citations: [] }], retrieved: [], ...cost };
    }
    const found: { text: string; ref: ReturnType<typeof pageRef>; doc: number; page: number }[] = [];
    for (const g of c.gold_pages) {
      const text = this.corpus.pages.get(g) ?? "";
      const sums = c.worked_out ?? [], parts = sums.flatMap((w) => w.split("=")[0]!.match(/\$?\d[\d.,]*%?/g) ?? []).map((p) => p.replace(/[$.]/g, "\\$&"));
      for (const fact of [...c.expected_facts, ...parts]) { // a worked-out amount is on no page: the lines its figures come from are quoted
        const all = sentences(text);
        const at = all.findIndex((x) => new RegExp(fact, "i").test(normalise(x)));
        // A real model quotes enough words to be checked; a one-line table cell ("E24.") is extended with the text after it (the Worker rejects very short quotes).
        let s = at < 0 ? undefined : all[at];
        for (let k = at + 1; s !== undefined && s.split(" ").length < 4 && k < all.length; k++) s = `${s} ${all[k]}`;
        if (s && !found.some((x) => x.text === s)) { const m = /^d(\d+):p(\d+)$/.exec(g)!; found.push({ text: s, ref: g, doc: Number(m[1]), page: Number(m[2]) }); }
      }
    }
    if (f === "false_refusal") return { ...base, status: "not_in_documents", parts: [], retrieved: [], ...cost };
    let citations = found.map((x, i) => ({ chunk_id: `C${i + 1}`, doc_id: x.doc, page: x.page, quote: x.text, verified: true }));
    if (f === "wrong_page") {
      const elsewhere = [...this.corpus.pages.keys()].find((k) => !c.allowed_pages.includes(k))!; // a real page that is not allowed for this question
      const m = /^d(\d+):p(\d+)$/.exec(elsewhere)!;
      citations = citations.map((x) => ({ ...x, doc_id: Number(m[1]), page: Number(m[2]) }));
    }
    if (f === "unverified_quote") citations = citations.map((x) => ({ ...x, quote: "Brightnook offers a lifetime guarantee on every repair" }));
    if (f === "no_citations") citations = [];
    const text = f === "wrong_fact" ? "I am not sure about the details." : [...found.map((x) => x.text), ...(c.worked_out ?? [])].join(" ");
    const retrieved = c.gold_pages.map((p, i) => ({ chunk_id: `C${i + 1}`, doc_id: Number(/^d(\d+)/.exec(p)![1]), page: Number(/p(\d+)$/.exec(p)![1]) }));
    return { ...base, status: "answered", parts: [{ text, citations }], retrieved, ...cost };
  }

  async log(requestId: string): Promise<LogRow | null> {
    if (this.fault === "no_log") return null;
    const c = this.current.get(requestId);
    if (!c) return null;
    return { request_id: requestId, question: c.question, status: c.expected_status, sources: [], retrieved_chunk_ids: ["C1"], input_tokens: 2800, output_tokens: 350, neurons: 30, model: "oracle", latency_ms: 1500 };
  }
}
