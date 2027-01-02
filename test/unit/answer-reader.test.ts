import { describe, expect, it } from "vitest";
import { AnswerReader } from "../../src/answer-reader.ts";

const REPLY = { status: "answered", reason: "", missing: "", parts: [{ citations: [{ chunk_id: "C1", quote: 'a "quoted" {brace} ] \\ end' }], worked_out: [{ do: "×", figures: [{ is: "50%", from: "50% of the fee" }, { is: "$119", from: "$119" }], gives: "$59.50" }], text: "One, with a \u201cmark\u201d and ünïcode 🙂." }, { citations: [], worked_out: [], text: "Two." }], partial: true };
const read = (text: string, size: number) => { const r = new AnswerReader(), log: string[] = []; for (let i = 0; i < text.length; i += size) { r.push(text.slice(i, i + size)); log.push(`${Object.keys(r.fields).length}/${r.parts.length}`); } return { r, log }; };

describe("reading the reply while it is written", () => {
  for (const [name, text] of [["close together", JSON.stringify(REPLY)], ["spread out", JSON.stringify(REPLY, null, 2)], ["inside a fence", "```json\n" + JSON.stringify(REPLY) + "\n```"], ["after a word", "Here: " + JSON.stringify(REPLY)]] as const)
    for (const size of [1, 2, 7, 64, 10_000]) it(`${name}, ${size} at a time`, () => { const { r } = read(text, size); const { parts, ...fields } = REPLY; expect(r.fields).toEqual(fields); expect(r.parts).toEqual(parts); });
  it("gives the status before the first point, and the first point before the second", () => {
    const { log } = read(JSON.stringify(REPLY), 1);
    expect(log.filter((x, i) => x !== log[i - 1])).toEqual(["0/0", "1/0", "2/0", "3/0", "3/1", "3/2", "4/2"]);
  });
  it("a reply that stops in the middle keeps what was finished", () => { const t = JSON.stringify(REPLY), { r } = read(t.slice(0, t.indexOf('"Two.')), 5); expect(r.parts).toHaveLength(1); expect(r.fields.partial).toBeUndefined(); });
  it("no parts, and a list that is not parts", () => { const { r } = read('{"status":"handoff","x":[{"a":1},{"b":2}],"parts":[],"reason":"asked"}', 3); expect(r.fields).toEqual({ status: "handoff", x: [{ a: 1 }, { b: 2 }], reason: "asked" }); expect(r.parts).toEqual([]); });
  it("text that is not JSON gives nothing and does not throw", () => { for (const t of ["", "I cannot help.", "]]}}", '{"status": answered}', '{{{"a"']) expect(read(t, 2).r.parts).toEqual([]); });
});
