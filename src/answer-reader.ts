// Reads the model's JSON reply while it is being written (audit of 31 Dec, A10): the fields that are finished, and each point as soon as its last bracket is there.
// It only looks ahead. `parseModelAnswer` still reads the whole reply at the end and decides whether it was in the form asked for.
export class AnswerReader {
  /** The finished top-level fields so far. */
  readonly fields: Record<string, unknown> = {};
  /** The finished points so far, as written; not checked. */
  readonly parts: unknown[] = [];
  private text = "";
  private at = 0; // the next character to look at
  private depth = 0;
  private inString = false;
  private key: string | null = null; // the top-level field being written
  private from = -1; // where the value, the key or the point that is being written began

  push(more: string): void {
    this.text += more;
    for (; this.at < this.text.length; this.at++) {
      const c = this.text[this.at]!;
      if (this.inString) {
        if (c === "\\") { if (this.at + 1 >= this.text.length) return; this.at++; } // the escaped character comes with the next piece
        else if (c === '"') { this.inString = false; if (this.depth === 1) this.endOfWord(); }
        continue;
      }
      if (c === '"') { this.inString = this.depth > 0; if (this.depth === 1 && this.from < 0) this.from = this.at; }
      else if (c === "{" || c === "[") { this.depth++; if ((this.depth === 2 && this.from < 0) || (this.depth === 3 && this.key === "parts" && c === "{")) this.from = this.at; }
      else if (c === "}" || c === "]") {
        // `true` and numbers have no end of their own: the comma or the bracket after them ends them.
        if (this.depth === 1) this.endOfValue(this.at);
        this.depth--;
        if (this.depth === 2 && this.key === "parts" && c === "}") { this.keep(this.at + 1, (v) => this.parts.push(v)); }
        else if (this.depth === 1) this.endOfValue(this.at + 1);
      } else if (this.depth === 1) {
        if (c === ",") this.endOfValue(this.at);
        else if (this.key !== null && this.from < 0 && /[\w-]/.test(c)) this.from = this.at;
      }
    }
  }
  private endOfWord(): void {
    if (this.key === null) this.keep(this.at + 1, (v) => { this.key = String(v); }); else this.endOfValue(this.at + 1);
  }
  private endOfValue(to: number): void {
    if (this.key !== null && this.key !== "parts" && this.from >= 0) { const k = this.key; this.keep(to, (v) => { this.fields[k] = v; }); }
    if (this.key !== null && (this.text[to - 1] === "]" || this.key !== "parts")) this.key = null;
    this.from = -1;
  }
  private keep(to: number, use: (v: unknown) => void): void {
    const piece = this.text.slice(this.from, to);
    this.from = -1;
    try { use(JSON.parse(piece)); } catch { /* the whole reply is read again at the end */ }
  }
}
