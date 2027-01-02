import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import { readFigure, wordsFit } from "../../src/figures.ts";
import type { ChatModel } from "../../src/ports/model.ts";
import { appEnv, citesFirst, makeDeps, resetDb, scriptedChat } from "./helpers.ts";

// The reply in pieces, as the page reads it: one JSON object on a line. Second list of 31 Dec: when the main point failed twice, the visitor read side points only.
beforeEach(resetDb);
type Line = { event: string; what?: string; part?: { text: string }; body?: { status: string; lost?: string; dropped: number; parts: { text: string }[] } };
const QUESTION = "What do 2 visits at $89 each cost?", SIDE = "It is in the document.";
const total = (gives: string) => (req: Parameters<ChatModel["chat"]>[0]) => {
  const good = JSON.parse(citesFirst(SIDE)(req)), { citations } = good.parts[0];
  good.parts.unshift({ citations, worked_out: [{ do: "×", figures: [{ is: "2 visits", from: "2 visits" }, { is: "$89", from: "$89" }], gives }], text: `The 2 visits cost ${gives}.` });
  return JSON.stringify(good);
};
async function lines(first: string, second: string): Promise<Line[]> {
  let n = 0;
  const deps = await makeDeps({ chat: scriptedChat("fake:main", (req) => total(n++ === 0 ? first : second)(req)) });
  const res = await createApp(deps).fetch(new Request("https://demo.test/api/ask", { method: "POST", headers: { "content-type": "application/json", accept: "application/x-ndjson", origin: "https://demo.test", "cf-connecting-ip": "203.0.113.7", "user-agent": "TestBrowser/1" }, body: JSON.stringify({ question: QUESTION, session_id: "visitor-session-0031", live: true }) }), appEnv());
  return (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as Line);
}

it("the runtime that serves visitors knows the units and the months of the other languages", () => {
  const today = new Date("2026-12-31T04:00:00Z"), reads = (is: string, w: string) => wordsFit(w, readFigure(is, today)!, { all: w, question: w, today, english: false });
  expect([reads("2 hours", "2 Stunden"), reads("2 months", "2 Stunden"), reads("2 weeks", "2 semaines"), reads("2 days", "2 semaines"), reads("12 February 2026", "12 février 2026"), reads("12 March 2026", "12 février 2026")]).toEqual([true, false, true, false, true, false]);
});

describe("the reply in pieces", () => {
  it("a right sum is the first line after the pages, and nothing is said to be lost", async () => {
    const l = await lines("$178", "$178");
    expect(l.map((x) => x.part?.text ?? x.event)).toEqual(["pages", "The 2 visits cost $178.", SIDE, "end"]);
    expect(l.at(-1)!.body).not.toHaveProperty("lost");
  });
  it("a sum that is wrong twice is said to be lost before the side point is sent, and again in the whole reply", async () => {
    const l = await lines("$179", "$187");
    expect(l.map((x) => x.part?.text ?? x.event)).toEqual(["pages", "lost", SIDE, "end"]);
    expect(l[1]!.what).toBe("amount");
    expect(l.at(-1)!.body).toMatchObject({ status: "answered", lost: "amount", dropped: 1, parts: [{ text: SIDE }] });
    expect(JSON.stringify(l)).not.toMatch(/\$179|\$187/);
  });
  it("wrong first and right at the second try: the sum comes first, and nothing is lost", async () => {
    const l = await lines("$179", "$178");
    expect(l.map((x) => x.part?.text ?? x.event)).toEqual(["pages", "The 2 visits cost $178.", SIDE, "end"]);
  });
});
