import { describe, expect, it } from "vitest";
import { answerFlow, CallFailed } from "../../src/answer-flow.ts";
import { BadOutput } from "../../src/errors.ts";
import type { Chunk, PageText } from "../../src/types.ts";

const text = "Labour (our work) 12 months. Parts fitted by Brightnook 24 months.";
const chunk: Chunk = { id: "C1", doc_id: 1, page: 1, heading: "Warranty policy", text };
const page: PageText = { doc_id: 1, page: 1, text };
const reply = (status: string, t = "", quote = "Labour (our work) 12 months", reason?: string) => JSON.stringify({ status, parts: t ? [{ text: t, citations: [{ chunk_id: "C1", quote }] }] : [], ...(reason ? { reason } : {}) });
async function run(...replies: string[]) {
  let calls = 0;
  const r = await answerFlow("How long is labour covered?", [chunk], { call: async () => ({ text: replies[calls++]! }), more: async (_p, have) => have, pages: async () => [page] });
  return { status: r.answer.status, retry: r.retry, parts: r.answer.parts.length, calls };
}
describe("answerFlow: the one more try after a failed check", () => {
  const wrong = reply("answered", "Labour is covered for 24 months.");
  it("uses the second answer when it passes", async () => expect(await run(wrong, reply("answered", "Labour is covered for 12 months."))).toEqual({ status: "answered", retry: "fixed", parts: 1, calls: 2 }));
  // Found by the review of the fixes, 2026-12-30: the second reply turned a failed check into a denial that the documents say anything.
  it("never turns a failed check into 'not in the documents'", async () => expect(await run(wrong, reply("not_in_documents"))).toEqual({ status: "unchecked", retry: "no_better", parts: 0, calls: 2 }));
  it("or into a hand-off the visitor did not ask for", async () => expect(await run(wrong, reply("handoff", "", "", "other"))).toMatchObject({ status: "unchecked", retry: "no_better" }));
  it("stays unchecked when the second answer fails too", async () => expect(await run(wrong, wrong)).toMatchObject({ status: "unchecked", retry: "no_better" }));
});

// Row 54 of the fourth test (2026-12-30): "I want a refund, what are the rules?" got a reply longer than the limit; the second try sent the same words and was cut off too.
describe("answerFlow: a reply that was too long", () => {
  const good = reply("answered", "Labour is covered for 12 months.");
  const go = async (error: Error) => { const users: string[] = []; const r = await answerFlow("What are the rules?", [chunk], { call: async (p) => { users.push(p.user); if (users.length === 1) throw error; return { text: good }; }, more: async (_p, h) => h, pages: async () => [page] }); return { r, users }; };
  it.each(["the reply was cut off at its length limit", "the reply stopped early (max_tokens)"])("the second try asks for less: %s", async (why) => {
    const { r, users } = await go(new BadOutput(why));
    expect(users).toHaveLength(2);
    expect(users[0]).not.toContain("too long");
    expect(users[1]).toMatch(/too long[^]*at most three/);
    expect(r.answer).toMatchObject({ status: "answered", short: true });
    expect(r.answer.partial).toBeUndefined(); // the pages do cover it (row 62)
  });
  it("after a call that ran out of time the second try asks for less too, without saying that the reply was too long", async () => {
    const { r, users } = await go(new CallFailed("no answer in time", true));
    expect(users[1]).toMatch(/at most three/);
    expect(users[1]).not.toMatch(/too long|cut off/);
    expect(r.answer).toMatchObject({ status: "answered" });
    expect(r.answer.short).toBeUndefined(); // one part: nothing was left out for length
  });
  it("any other failure is tried again as it was", async () => { const { r, users } = await go(new BadOutput("not JSON")); expect(users[1]).toBe(users[0]); expect(r.answer.partial).toBeUndefined(); });
});

// Retest row 34, and finding 5 of the independent review of its fix (2026-12-30): the safety words of a code's row reach the visitor however the answer quotes that row.
describe("answerFlow: a code's safety words", () => {
  const row = "E02 Water level too high Stop and call Brightnook. Close the tap and switch off at the circuit breaker E04 Leak detected in the base tray Stop and call Brightnook. Close the tap at once E05 Door not latched Close the door";
  const c: Chunk = { id: "C1", doc_id: 8, page: 6, heading: "Error codes", text: row };
  const say = async (question: string, t: string, quote: string) => (await answerFlow(question, [c], { call: async () => ({ text: reply("answered", t, quote) }), more: async (_p, h) => h, pages: async () => [{ doc_id: 8, page: 6, text: row }] })).answer.parts.map((p) => p.text).join(" ");
  it.each([["the quote starts with the code", "E04 Leak detected in the base tray"], ["the quote leaves the code out", "Leak detected in the base tray"]])("%s", async (_n, quote) => { const t = await say("what is E04", "E04 means a leak was detected in the base tray.", quote); expect(t).toContain("Stop and call Brightnook."); expect(t).toContain("Close the tap at once."); });
  it("the code stands only in the question", async () => expect(await say("my dishwasher shows E04", "A leak was detected in the base tray.", "Leak detected in the base tray")).toContain("Close the tap at once."));
  it("an instruction said only in part is given whole", async () => expect(await say("what is E02", "E02 means the water level is too high. Stop and call Brightnook, and close the tap.", "E02 Water level too high")).toContain("switch off at the circuit breaker"));
  it("nothing is said twice", async () => expect(await say("what is E04", "E04 is a leak in the base tray. Stop and call Brightnook, and close the tap at once.", "E04 Leak detected in the base tray")).not.toMatch(/Stop and call.*Stop and call/));
  // 31 Dec, the third list: "a question about a code that fits several rows gets two bare lines at the end, after the points already said it for each code. Nobody can tell which code they are for."
  describe("an answer about more than one code", () => {
    const rows = "E07 Water too hot: over 75 degrees C in the tub Switch off and wait 30 minutes with the door open. Restart. If E07 returns, stop and call Brightnook E15 Supply voltage is below 100 V Do not use the machine. Wait 30 minutes and try again. If E15 returns, stop and call Brightnook E16 Door lock motor fault Stop and call Brightnook";
    const two = async (question: string, a: string, b: string, qa = "E07 Water too hot: over 75 degrees C in the tub", qb = "E15 Supply voltage is below 100 V") => (await answerFlow(question, [{ ...c, text: rows }], { call: async () => ({ text: JSON.stringify({ status: "answered", missing: "", parts: [[a, qa], [b, qb]].map(([text, quote]) => ({ text, citations: [{ chunk_id: "C1", quote }] })) }) }), more: async (_p, h) => h, pages: async () => [{ doc_id: 8, page: 6, text: rows }] })).answer.parts.map((p) => p.text);
    const E07 = "E07 means the water is too hot.", E15 = "E15 means the supply voltage is too low.";
    it("each line names the code it is for", async () => expect(await two("my dishwasher stops, what can it be", E07, E15)).toEqual([E07, E15, "E07: Switch off and wait 30 minutes with the door open.", "E15: Do not use the machine."]));
    it("what one code's point says does not stand for another code", async () => expect(await two("my dishwasher stops, what can it be", `${E07} Switch it off and wait 30 minutes with the door open.`, `${E15} Switch it off.`, "E07 Water too hot: over 75 degrees C in the tub Switch off and wait 30 minutes with the door open")).toEqual([expect.any(String), expect.any(String), "E15: Do not use the machine."]));
    it("nothing is added when each point says it in its own words", async () => {
      expect(await two("my dishwasher stops, what can it be", `${E07} With the machine switched off, wait 30 minutes with the door open.`, `${E15} Stop using the machine and try again after 30 minutes.`, "E07 Water too hot: over 75 degrees C in the tub Switch off and wait 30 minutes with the door open", "E15 Supply voltage is below 100 V Do not use the machine. Wait 30 minutes and try again")).toHaveLength(2);
      expect(await two("mein Geschirrspüler bleibt stehen, was ist das und was soll ich tun", "E07: Das Wasser ist zu heiß. Schalten Sie das Gerät aus und warten Sie 30 Minuten.", "E15: Die Spannung ist zu niedrig. Benutzen Sie das Gerät nicht.", "E07 Water too hot: over 75 degrees C in the tub Switch off and wait 30 minutes with the door open", "E15 Supply voltage is below 100 V Do not use the machine. Wait 30 minutes and try again")).toHaveLength(2);
    });
  });
  // Third test, row 50: taking the last step out after a second try went unnoticed.
  it("they come with the second try's answer too", async () => {
    const replies = [reply("answered", "E04 means a leak of 9 litres.", "E04 Leak detected in the base tray"), reply("answered", "E04 means a leak was detected in the base tray.", "E04 Leak detected in the base tray")];
    let calls = 0;
    const r = await answerFlow("what is E04", [c], { call: async () => ({ text: replies[calls++]! }), more: async (_p, h) => h, pages: async () => [{ doc_id: 8, page: 6, text: row }] });
    expect(r.retry).toBe("fixed");
    expect(r.answer.parts.map((p) => p.text).join(" ")).toContain("Close the tap at once.");
  });
});

// Everyday question V15 (2026-12-30): "how much do you charge" lost its $89. The second try put that point right, but had fewer points than the first, so all of it was thrown away.
describe("a point put right by the second try", () => {
  const page: Chunk = { id: "C1", doc_id: 7, page: 1, heading: "Prices", text: "A standard call-out is $89. The first 30 minutes of labour are included. A Saturday visit is $119. An emergency costs $189." };
  const part = (text: string, quote: string) => ({ text, citations: [{ chunk_id: "C1", quote }] });
  const sat = part("A Saturday visit is $119.", "A Saturday visit is $119."), em = part("An emergency costs $189.", "An emergency costs $189.");
  const bad = part("A standard call-out is $89 with 30 minutes included.", "A standard call-out is $89."), good = part("A standard call-out is $89 with 30 minutes included.", "A standard call-out is $89. The first 30 minutes of labour are included.");
  const say = (...parts: object[]) => JSON.stringify({ status: "answered", parts });
  const run = async (...replies: string[]) => { let n = 0; const r = await answerFlow("how much do you charge", [page], { call: async () => ({ text: replies[n++]! }), more: async (_p, h) => h, pages: async () => [{ doc_id: 7, page: 1, text: page.text }] }); return { ...r.answer, retry: r.retry }; };
  it("joins what had already passed, once each", async () => {
    const a = await run(say(bad, sat, em), say(good));
    expect(a.parts.map((p) => /\$\d+/.exec(p.text)![0]).sort()).toEqual(["$119", "$189", "$89"]);
    expect(a).toMatchObject({ dropped: 0, retry: "fixed" });
  });
  it("one that is still wrong stays out, and is counted", async () => {
    const a = await run(say(bad, sat, em), say(bad, sat));
    expect(a.parts).toHaveLength(3); // the page's own words stand for the one that is missing
    expect(a.dropped).toBe(1);
  });
});

// Audit of 31 December, E6: the word rules written for the free model are gone. What is left is the order of things, for every question alike.
describe("the second search", () => {
  const list: Chunk = { id: "C1", doc_id: 1, page: 1, heading: "What we do", text: "We repair electric dryers and ovens." }, no: Chunk = { id: "C2", doc_id: 1, page: 4, heading: "Payment", text: "We do not repair: Commercial equipment, such as kitchen equipment in restaurants." };
  const say = (t: string, id: string, quote: string, more = {}) => JSON.stringify({ status: "answered", parts: [{ text: t, citations: [{ chunk_id: id, quote }] }], ...more });
  const yes = "We repair dryers.", q = "We repair electric dryers", refused = say("We do not repair commercial equipment.", "C2", "Commercial equipment, such as kitchen equipment in restaurants.");
  const missing = (phrase: string, more = {}) => JSON.stringify({ status: "answered", missing: phrase, parts: [], ...more }), nothing = JSON.stringify({ status: "not_in_documents", parts: [] });
  async function ask(found: Chunk[] | null, ...replies: string[]) {
    const asked: string[] = [], prompts: string[] = [], order: string[] = [];
    const r = await answerFlow("we run a hotel laundry, can you repair the dryers", [list], { call: async (p) => { prompts.push(p.user); return { text: replies[prompts.length - 1]! }; }, searching: () => order.push("searching"), point: (p) => order.push(p.text), more: async (phrase, have) => { asked.push(phrase); if (!found) throw new Error("the search is down"); return [...have, ...found]; }, pages: async (cs) => cs.map((c) => ({ doc_id: c.doc_id, page: c.page, text: c.text })) });
    return { status: r.answer.status, said: r.answer.parts.map((p) => p.text).join(" "), reason: r.answer.reason, second: r.second, asked, prompts, order, calls: prompts.length };
  }
  it("a fact the model names is searched for once, and the visitor is told before the answer comes", async () => {
    const r = await ask([no], missing("commercial equipment, business customers"), refused);
    expect(r).toMatchObject({ asked: ["commercial equipment, business customers"], calls: 2, said: "We do not repair commercial equipment.", order: ["searching", "We do not repair commercial equipment."] });
    expect(r.prompts[1]).toMatch(/Answer now/);
  });
  it("nothing is shown of a first reply that says a fact is missing", async () => expect((await ask([no], say(yes, "C1", q, { missing: "commercial equipment" }), refused)).order).toEqual(["searching", "We do not repair commercial equipment."]));
  it("a price that no page gives is not in the documents, whatever stands near it", async () => expect(await ask([no], missing("installation price"), nothing)).toMatchObject({ status: "not_in_documents", said: "" }));
  it("a second look never turns points in hand into \"not in the documents\"", async () => expect(await ask([no], say(yes, "C1", q, { missing: "call-out fee" }), nothing)).toMatchObject({ status: "answered", said: yes, calls: 2 }));
  it("a hand-off is not searched for, whatever phrase comes with it", async () => expect(await ask([no], JSON.stringify({ status: "handoff", parts: [], reason: "asked", missing: "call-out fee" }))).toMatchObject({ status: "handoff", calls: 1, asked: [] }));
  it("a search that is down still gives an answer from what is there", async () => expect(await ask(null, missing("dryer call-out fee"), say(yes, "C1", q))).toMatchObject({ status: "answered", said: yes, calls: 2 }));
  it("a point said twice reaches the visitor once", async () => expect((await ask([], JSON.stringify({ status: "answered", parts: [1, 2].map(() => ({ text: yes, citations: [{ chunk_id: "C1", quote: q }] })) }))).said).toBe(yes));
});

// A10: what a visitor has read stays. A point is shown the moment it has passed, never changed and never taken back.
describe("points as they are written", () => {
  const page: Chunk = { id: "C1", doc_id: 7, page: 1, heading: "Prices", text: "A standard call-out is $89. A Saturday visit is $119. An emergency costs $189." };
  const part = (text: string, quote = text) => ({ text, citations: [{ chunk_id: "C1", quote }] });
  const std = part("A standard call-out is $89."), sat = part("A Saturday visit is $119."), em = part("An emergency costs $189."), badStd = part("A standard call-out is $95.", "A standard call-out is $89."), badEm = part("An emergency costs $195.", "An emergency costs $189.");
  const say = (...parts: object[]) => JSON.stringify({ status: "answered", missing: "", parts });
  async function run(...replies: string[]) {
    const order: string[] = []; let n = 0;
    const r = await answerFlow("how much do you charge", [page], { point: (p) => order.push(p.text), more: async (_p, h) => h, pages: async () => [{ doc_id: 7, page: 1, text: page.text }],
      call: async (_p, onText) => { const text = replies[n++]!; order.push(`call ${n}`); for (let i = 0; i < text.length; i += 7) onText?.(text.slice(i, i + 7)); await new Promise((r) => setTimeout(r, 5)); order.push(`end ${n}`); return { text }; } });
    return { ...r, order };
  }
  it("each comes before the reply has ended, and the answer is what was shown", async () => { const r = await run(say(std, sat)); expect(r.order).toEqual(["call 1", std.text, sat.text, "end 1"]); expect(r.answer.parts.map((p) => p.text)).toEqual([std.text, sat.text]); });
  it("none is shown before the reply has said that no fact is missing, even when it writes the points first", async () => {
    const said = (missing: string) => JSON.stringify({ status: "answered", parts: [std], missing });
    expect((await run(said(""))).order).toEqual(["call 1", std.text, "end 1"]);
    expect((await run(said("the Saturday price"), say(sat))).order).toEqual(["call 1", "end 1", "call 2", sat.text, "end 2"]);
  });
  it("a later point that fails holds nothing back, and is added when put right", async () => { const r = await run(say(std, badEm, sat), say(em)); expect(r.order).toEqual(["call 1", std.text, sat.text, "end 1", "call 2", em.text, "end 2"]); expect(r).toMatchObject({ retry: "fixed", answer: { dropped: 0 } }); });
  it("the first point is the answer: when it fails, the others wait for it", async () => { const r = await run(say(badStd, sat), say(std)); expect(r.order).toEqual(["call 1", "end 1", "call 2", std.text, "end 2", sat.text]); });
  it("when it is never put right, the others are shown and the visitor is told that a point was left out", async () => { for (const second of [say(badStd), say()]) { const r = await run(say(badStd, sat), second); expect(r.answer).toMatchObject({ status: "answered", dropped: 1 }); expect(r.answer.parts.map((p) => p.text)).toEqual(["The page says: “A standard call-out is $89”.", sat.text]); } });
  it("two that failed, one put right: one is left out, said or not", async () => { for (const second of [say(std), say(std, badEm)]) expect((await run(say(badStd, sat, badEm), second)).answer).toMatchObject({ dropped: 1 }); });
});

// 31 Dec, the second list: when the main point was lost after the second try, the visitor read side points only ("You don't pay the call-out fee on top"), and a second try that put anything at all counted as good.
// H27 of the scored set, run 11 (2 Jan 2027): asked for a price that no page gives, the app said who does the work.
describe("asked only what it costs, and no price is given", () => {
  const body = "Installation of the DW-400 is done by a Brightnook technician. A second appliance costs $40. Fitting is included. We do not repair TVs. The fixed price already includes the part. The deposit is 20% of the price.";
  const manual: Chunk = { id: "C1", doc_id: 8, page: 3, heading: "Installation", text: body }, other: Chunk = { id: "C5", doc_id: 5, page: 2, heading: "Prices", text: "Prices for repairs are listed here." };
  const who = "A Brightnook technician installs the DW-400.", whoQuote = "Installation of the DW-400 is done by a Brightnook technician.", forty = "A second appliance costs $40.";
  const part = (text: string, quote: string) => ({ text, citations: [{ chunk_id: "C1", quote }] }), say = (parts: object[], missing = "") => JSON.stringify({ status: "answered", missing, parts });
  const nothing = JSON.stringify({ status: "not_in_documents", parts: [] });
  /** Each reply comes in pieces, as it does live; `seen` is what the visitor was shown while it was written. */
  async function ask(q: string, ...replies: (string | Error)[]) {
    let calls = 0; const seen: string[] = [];
    const call = async (_p: unknown, onText?: (t: string) => void) => { const r = replies[calls++]!; if (r instanceof Error) throw r; for (let i = 0; i < r.length; i += 7) onText?.(r.slice(i, i + 7)); return { text: r }; };
    const r = await answerFlow(q, [manual], { call, point: (x) => seen.push(x.text), more: async (_p, have) => [...have, other], pages: async (cs) => cs.map((c) => ({ doc_id: c.doc_id, page: c.page, text: c.text })) });
    expect(seen).toEqual(r.answer.parts.map((x) => x.text)); // nothing is shown and then taken away
    return { status: r.answer.status, said: seen, calls };
  }
  const ONLY = ["What is the price of fitting the DW-400 dishwasher?", "How much does it cost to install a DW-400?", "What is the installation fee for a DW-400?", "How much is it to have the DW-400 and a dryer installed?"];
  const TWO = ["Who installs the DW-400, and what does it cost?", "Do you install dishwashers and how much is it?", "How much is it to install a DW-400? And who does it?", "Does a technician have to install the DW-400, and how much is that?", "Can I pay in cash, and what is the fee for a card?"];
  it.each(ONLY)("is not in the documents, in one look: %s", async (q) => expect(await ask(q, say([part(who, whoQuote)]))).toEqual({ status: "not_in_documents", said: [], calls: 1 }));
  it.each([["finds nothing", nothing], ["says it again", say([part(who, whoQuote)])], ["fails", new CallFailed("down")]])("nor after a second look that %s", async (_n, second) =>
    expect(await ask(ONLY[1]!, say([part(who, whoQuote)], "dishwasher installation price"), second, second)).toMatchObject({ status: "not_in_documents", said: [] }));
  it.each(["I can't give you a price for installing it.", "I don’t have a price for that, so please ask the support team.", "I cannot find a price for it.", "Before installation, do not use an extension cord.", "Have an outlet ready, and don’t use an extension cord."])("a point that only says so, or what the person must not do, is no answer either: %s", async (t) =>
    expect(await ask(ONLY[1]!, say([part(`${who} ${t}`, whoQuote)]))).toMatchObject({ status: "not_in_documents", said: [] }));
  it.each(TWO)("a question in two parts keeps the part that was answered: %s", async (q) => {
    expect(await ask(q, say([part(who, whoQuote)]))).toMatchObject({ status: "answered", said: [who] });
    expect(await ask(q, say([part(who, whoQuote)], "price"), nothing)).toMatchObject({ status: "answered", said: [who] });
  });
  it.each([["a price", forty, forty], ["that nothing is charged", "Fitting is included.", "Fitting is included."], ["what is in the price", "The fixed price already includes the part.", "The fixed price already includes the part."],
    ["a share of it", "The deposit is 20% of the price.", "The deposit is 20% of the price."], ["that we do not do it", "We do not repair TVs.", "We do not repair TVs."], ["that they do not pay it", "If it is fitted with the first one, you don't pay for it.", "Fitting is included."], ["the same in other words", "TV repair isn't one of our services.", "We do not repair TVs."]])("an answer that gives %s is kept", async (_n, text, quote) => {
    expect(await ask(ONLY[1]!, say([part(text, quote)]))).toMatchObject({ status: "answered", said: [text] });
    expect(await ask(ONLY[1]!, say([part(text, quote)], "price"), nothing)).toMatchObject({ status: "answered", said: [text] });
  });
  it("a price that comes after another point brings that point with it", async () => expect(await ask(ONLY[1]!, say([part(who, whoQuote), part(forty, forty)]))).toMatchObject({ status: "answered", said: [who, forty] }));
  it("a price that fails its check is still asked for once more, and the other point stays", async () => {
    expect(await ask(ONLY[1]!, say([part("It costs $45.", forty), part(who, whoQuote)]), say([part(forty, forty)]))).toMatchObject({ status: "answered", said: [forty, who], calls: 2 });
    expect(await ask(ONLY[1]!, say([part("It costs $45.", forty)]), say([part(who, whoQuote)]))).toMatchObject({ status: "answered", said: [`The page says: “${forty.slice(0, -1)}”.`, who], calls: 2 });
  });
  it("a question that asks for no price keeps its answer", async () => expect(await ask("Who installs the DW-400?", say([part(who, whoQuote)]))).toMatchObject({ status: "answered", said: [who] }));
});

describe("the main point is lost after the second try", () => {
  const page: Chunk = { id: "C1", doc_id: 7, page: 1, heading: "Prices", text: "An evening call-out is $119. Labour is $95 per hour. A standard call-out is $89. The call-out fee includes the first 30 minutes. Parts are extra." };
  const cite = (quote: string) => [{ chunk_id: "C1", quote }], plain = (text: string, quote = text) => ({ citations: cite(quote), worked_out: [], text });
  const total = (gives: string, text = `The total is ${gives} for the evening visit with labour.`) => ({ citations: [...cite("An evening call-out is $119."), ...cite("Labour is $95 per hour.")], worked_out: [{ do: "+", figures: [{ is: "$119", from: "An evening call-out is $119" }, { is: "$95", from: "$95 per hour" }], gives }], text });
  const wrong = total("$224"), good = total("$214"), side = plain("The call-out fee includes the first 30 minutes."), extra = plain("Parts are extra."), std = plain("A standard call-out is $89.");
  const RULE = "The page says: “An evening call-out is $119” and “Labour is $95 per hour”.";
  const say = (...parts: object[]) => JSON.stringify({ status: "answered", missing: "", parts });
  async function run(...replies: (string | Error)[]) {
    const order: string[] = []; let n = 0;
    const r = await answerFlow("what is the total for an evening visit and an hour of work", [page], { point: (p) => order.push(p.text), lost: (what) => order.push(`LOST ${what}`), more: async (_p, h) => h, pages: async () => [{ doc_id: 7, page: 1, text: page.text }],
      call: async (_p, onText) => { const text = replies[n++]!; if (text instanceof Error) throw text; onText?.(text); return { text }; } });
    return { ...r, order };
  }
  it("it is said, with what kind of figure it was, and before anything else is shown", async () => { const r = await run(say(wrong, side), say(wrong)); expect(r.order).toEqual(["LOST amount", RULE, side.text]); expect(r.answer).toMatchObject({ status: "answered", lost: "amount", dropped: 1 }); });
  // 2 Jan 2027: "$399.50" as the first point and, after the second try, as the third.
  it("a total that stands there already is not said again by the second try", async () => {
    const bad = plain("Parts are 15% extra.", "Parts are extra."), once = total("$214", "So you went ahead: the evening visit with labour still comes to a total of $214."), twice = { ...once, citations: [...once.citations, ...cite("The call-out fee includes the first 30 minutes.")] };
    const r = await run(say(good, bad), say(twice, extra)); expect(r.order).toEqual([good.text, extra.text]); expect(r.answer).toMatchObject({ dropped: 0 });
    expect((await run(say(good, bad), say(twice))).answer, "what failed is still named as left out").toMatchObject({ dropped: 1 });
  });
  it("but one that says more is: another case, a not, another figure, or only few of the same words", async () => {
    const bad = plain("Parts are 15% extra.", "Parts are extra.");
    for (const t of ["If you approve later, the total is $214 for the evening visit with labour.", "The total of $214 for the evening visit with labour is not final.", "The total is $214 for the evening visit with labour after the first 30 minutes.", "You owe $214 once the technician has finished."]) {
      const more = total("$214", t), r = await run(say(good, bad), say({ ...more, citations: [...more.citations, ...cite("The call-out fee includes the first 30 minutes.")] })); expect(r.order, t).toEqual([good.text, t]);
    }
  });
  it("a point about something else does not stand in for it", async () => { const r = await run(say(wrong, side), say(extra)); expect(r.order).toEqual(["LOST amount", RULE, extra.text, side.text]); expect(r).toMatchObject({ retry: "better", answer: { lost: "amount", dropped: 1 } }); });
  it("nor does the same sentence without its sum", async () => { const r = await run(say(wrong), say(std)); expect(r.order).toEqual(["LOST amount", RULE, std.text]); });
  it("an empty point is nothing that was lost: no second try, nothing said", async () => { const r = await run(say(good, { ...wrong, text: " " }), new Error("asked again")); expect(r.order).toEqual([good.text]); expect(r.answer).toMatchObject({ dropped: 0 }); expect(r.answer).not.toHaveProperty("lost"); });
  it("put right, it is shown at once, before what waited, and nothing is said", async () => { const r = await run(say(wrong, side), say(extra, good)); expect(r.order).toEqual([good.text, extra.text, side.text]); expect(r.answer.lost).toBeUndefined(); expect(r).toMatchObject({ retry: "fixed", answer: { dropped: 0 } }); });
  it("a first point without a sum: said in other words it is back, another subject is not", async () => {
    const bad = plain("An evening call-out is $129.", "An evening call-out is $119."), back = plain("For an evening call-out you pay $119.", "An evening call-out is $119.");
    expect((await run(say(bad, extra), say(back))).order).toEqual([back.text, extra.text]);
    const r = await run(say(bad, extra), say(side)); expect(r.order).toEqual(["LOST main", "The page says: “An evening call-out is $119”.", side.text, extra.text]); expect(r.answer).toMatchObject({ lost: "main", dropped: 1 });
  });
  it("a point with a right sum that failed for another word is back when its sum is, so nobody is told that it is missing", async () => {
    const free = total("$214", "You pay $214 in total for the evening visit, and the first look is free."), again = total("$214", "An evening visit with an hour of labour comes to $214 in total.");
    const r = await run(say(free, side), say(again)); expect(r.order).toEqual([again.text, side.text]); expect(r).toMatchObject({ retry: "fixed", answer: { dropped: 0 } }); expect(r.answer).not.toHaveProperty("lost");
    // Still missing: what was worked out is named, not "the main point".
    expect((await run(say(free, side), say(extra))).order).toEqual(["LOST amount", RULE, extra.text, side.text]);
  });
  // 31 Dec, the third list: "when the first point fails and the second try gives a good answer in other words, it lands below the side points that waited, under 'Main point not confirmed'".
  it("the answer in quite other words stands first, and nobody is told that it is missing", async () => {
    const words = total("$214", "Expect to pay $214 altogether."), r = await run(say(total("$214", "The total is $214 for the evening visit with labour, and the first look is free."), side), say(words)); expect(r.order).toEqual([words.text, side.text]); expect(r.answer).not.toHaveProperty("lost");
    const sum = total("$214", "An evening visit and labour: $214."), s = await run(say(wrong, side), say(extra, sum)); expect(s.order).toEqual([sum.text, extra.text, side.text]); expect(s.answer).not.toHaveProperty("lost");
  });
  it("so does the answer without the figure that failed, when its first sentence still says it", async () => {
    const both = { ...total("$224", "You pay the evening call-out fee of $119. With an hour of labour that comes to $224.") }, back = plain("You pay the evening call-out fee of $119, and labour comes on top.", "An evening call-out is $119.");
    const r = await run(say(both, side), say(back)); expect(r.order).toEqual([back.text, side.text]); expect(r.answer).not.toHaveProperty("lost");
    // Its first sentence held the figure that failed: then it is still missing.
    expect((await run(say({ ...both, text: "You pay $224 for the evening call-out and an hour of labour. The call-out fee is $119." }, side), say(back))).order).toEqual(["LOST amount", back.text, side.text]);
  });
  it("a side point of the same reply is never the failed one put right, however near its words and its sum are", async () => {
    const other = total("$214", "The total for an evening visit with an hour of labour is $214."), back = plain("For the evening visit alone you pay $119.", "An evening call-out is $119.");
    const lead = { ...total("$224", "The total is $224 for the evening visit alone, with no labour."), citations: cite("An evening call-out is $119.") };
    const r = await run(say(lead, other, side), say(back)); expect(r.order[0]).not.toBe(other.text); expect(r.order.indexOf(back.text)).toBeLessThan(r.order.indexOf(other.text));
  });
  it("a sum put right for another point that failed is not taken for the answer", async () => {
    const other = total("$225", "On a holiday with two engineers the bill is $225."), fixed = total("$214", "On a holiday with two engineers the bill is $214.");
    const r = await run(say(wrong, side, other), say(fixed)); expect(r.order).toEqual(["LOST amount", fixed.text, side.text]); expect(r.answer).toMatchObject({ lost: "amount" });
  });
  it("nearly the same sentence is back when it holds a sum, whatever kind of figure that sum gave last", async () => {
    const length = { ...wrong, worked_out: [...good.worked_out, { do: "-", figures: [{ is: "2 hours", from: "nobody said" }, { is: "30 minutes", from: "first 30 minutes" }], gives: "1 hour 30 minutes" }] };
    const r = await run(say(length, side), say(good)); expect(r.order).toEqual([good.text, side.text]); expect(r.answer).not.toHaveProperty("lost");
  });
  it("a sum that comes after a first point is missed too, unless another sum gave the visitor such a figure", async () => {
    const r = await run(say(side, wrong), say(extra)); expect(r.order).toEqual([side.text, "LOST amount", RULE, extra.text]);
    expect((await run(say(good, total("$999", "In an emergency the total is $999.")), say())).answer).not.toHaveProperty("lost");
  });
  it("a second try that never came says it too, and so does a reply that broke off", async () => { expect((await run(say(wrong, side), new Error("down"))).order).toEqual(["LOST amount", RULE, side.text]); });
  it("the kind said is that of the result, not of the step that failed", async () => {
    const two = { ...wrong, worked_out: [{ do: "-", figures: [{ is: "2 hours", from: "an evening visit" }, { is: "30 minutes", from: "first 30 minutes" }], gives: "1 hour 30 minutes" }, ...wrong.worked_out] };
    expect((await run(say(two, side), say(two))).order).toEqual(["LOST amount", RULE, side.text]);
  });
  // 31 Dec, part 2: "when a date or total cannot be confirmed, say that, and give the rule itself with its quote".
  it("the rule comes with it, in Claude's words when it gives them, else in the page's, and is said once", async () => {
    const own = { citations: cite("An evening call-out is $119."), worked_out: [], text: "The evening call-out fee is $119 and labour comes on top." };
    const r = await run(say(wrong, side), say(extra, own)); expect(r.order).toEqual(["LOST amount", own.text, extra.text, side.text]);
    const page = await run(say(wrong), say()); expect(page.order).toEqual(["LOST amount", RULE]); expect(page.answer).toMatchObject({ status: "answered", lost: "amount", dropped: 1 }); expect(page.answer.parts[0]!.citations.map((c) => c.quote)).toEqual(["An evening call-out is $119.", "Labour is $95 per hour."]);
    expect((await run(say(own, wrong), say())).order).toEqual([own.text, "LOST amount"]);
  });
  it("a point without a sum brings no rule: nothing left to show is held back as before", async () => { const bad = plain("An evening call-out is $129.", "An evening call-out is $119."); expect((await run(say(bad), say())).answer).toMatchObject({ status: "unchecked" }); });
  it("a quote that is on no page is no rule", async () => { const made = { ...wrong, citations: cite("An evening call-out is $129.") }; expect((await run(say(made), say())).answer).toMatchObject({ status: "unchecked" }); });
  it("what else was left out is named: what it worked out, or the page it was about", async () => {
    const bad = plain("Parts are 15% extra.", "Parts are extra."), r = await run(say(good, bad, total("$999", "In an emergency the total is $999.")), say()); expect(r.answer).toMatchObject({ dropped: 2, left: [{ doc_id: 7, page: 1 }, { what: "amount" }] }); expect(r.answer).not.toHaveProperty("lost");
    expect((await run(say(wrong, side), say())).answer).not.toHaveProperty("left"); expect((await run(say(good, bad), say(extra))).answer.left ?? []).toEqual([]);
  });
});

// 2 Jan 2027, the last round: a second try that worked out some other figure of the same kind was taken as the refused one put right, so the amount that was asked for went missing without a word.
describe("a refused figure is back only when the visitor gets that figure", () => {
  const text = "Standard call-out weekdays 8 am to 6 pm $89. Emergency call-out $189. The first 30 minutes of labour are included in every call-out fee. Labour after the first 30 minutes $95 per hour. Interest on a late invoice is 1.5% per month. A statement of a repair is kept for 6 months.";
  const chunk: Chunk = { id: "C1", doc_id: 5, page: 1, heading: "Prices", text };
  const HALF = { do: "-", figures: [{ is: "1 hour", from: "an hour" }, { is: "30 minutes", from: "first 30 minutes" }], gives: "30 minutes" }, LABOUR = { do: "×", figures: [{ is: "$95 per hour", from: "$95 per hour" }, { is: "30 minutes", from: "first 30 minutes" }], gives: "$47.50" };
  const part = (text: string, worked_out: object[], ...quotes: string[]) => ({ citations: quotes.map((quote) => ({ chunk_id: "C1", quote })), worked_out, text });
  const say = (...parts: object[]) => JSON.stringify({ status: "answered", missing: "", parts });
  async function run(question: string, today: string, ...replies: string[]) {
    let n = 0; const told: string[] = [];
    const r = await answerFlow(question, [chunk], { today: new Date(today), lost: (w) => told.push(w), more: async (_p, h) => h, pages: async () => [{ doc_id: 5, page: 1, text }], call: async () => ({ text: replies[n++]! }) });
    return { ...r.answer, retry: r.retry, told, calls: n };
  }
  const INCLUDED = "The first 30 minutes of labour are included in every call-out fee.", RATE = "Labour after the first 30 minutes $95 per hour", STD = "Standard call-out weekdays 8 am to 6 pm $89";
  it("the normal weekday amount is not back with the one that adds the call-out fee (T31)", async () => {
    const q = "What do I pay if the repair takes an hour on a weekday?", plus = { do: "+", figures: [{ is: "$89", from: "$89" }, { is: "$47.50", from: "step 2" }], gives: "$136.50" };
    const refused = part("For a standard visit (weekdays 8 am to 6 pm), if you approve the repair on the day, you pay $47.50 for labour, plus any parts. This is for one hour of labour, with the first 30 minutes included and the rest at $95 per hour.", [{ ...HALF, do: "round up" }, LABOUR], STD, INCLUDED, RATE);
    const other = part("If the standard $89 call-out fee is not credited because you don't approve the repair on the day, one hour of labour comes to $136.50 including that fee, plus any parts fitted.", [HALF, LABOUR, plus], STD, INCLUDED, RATE);
    const r = await run(q, "2026-12-31", say(refused), say(other)); expect(r.calls).toBe(2); expect(r.parts.map((p) => p.text)).toContain(other.text); expect(r).toMatchObject({ lost: "amount", told: ["amount"], dropped: 1 });
    const fixed = part("For a standard visit, if you approve the repair on the day, you pay $47.50 for labour, plus any parts.", [HALF, LABOUR], STD, INCLUDED, RATE);
    expect(await run(q, "2026-12-31", say(refused), say(other, fixed))).toMatchObject({ retry: "fixed", told: [], dropped: 0 });
  });
  it("nor is a weekday bill with the emergency one (R01)", async () => {
    const q = "Your guy worked 2 and a half hours on my washing machine on Tuesday morning and fitted an $80 part, I said yes there and then. Whats the bill", hours = { do: "-", figures: [{ is: "2 hours 30 minutes", from: "2 and a half hours" }, { is: "30 minutes", from: "first 30 minutes" }], gives: "2 hours" }, labour = { do: "×", figures: [{ is: "$95 per hour", from: "$95 per hour" }, { is: "2 hours", from: "step 1" }], gives: "$190" };
    const sum = (gives: string, ...more: { is: string; from: string }[]) => ({ do: "+", figures: [{ is: "$190", from: "step 2" }, { is: "$80", from: "$80 part" }, ...more], gives });
    const refused = part("The bill for 2 and a half hours of labour and the $80 part is $270, and your first visit next year is $25 off.", [hours, labour, sum("$270")], INCLUDED, RATE);
    const emergency = part("For an emergency visit, the bill for 2 and a half hours of labour and the $80 part is $459.", [hours, labour, sum("$459", { is: "$189", from: "$189" })], "Emergency call-out $189", INCLUDED, RATE);
    expect(await run(q, "2026-12-31", say(refused), say(emergency))).toMatchObject({ lost: "amount", told: ["amount"], dropped: 1 });
  });
  it("nor is the interest owed today with the interest for a month (B10)", async () => {
    const q = "I got my invoice on 3rd Septmber 2026 for $250 and still have not paid, what interest do I owe today?", a = { do: "×", figures: [{ is: "1.5%", from: "1.5% per month" }, { is: "$250", from: "$250" }], gives: "$3.75" }, LATE = "Interest on a late invoice is 1.5% per month";
    const refused = part("The interest you owe today on your $250 invoice is $15, at $3.75 a month.", [a, { do: "×", figures: [{ is: "$3.75", from: "step 1" }, { is: "4", from: "four months late" }], gives: "$15" }], LATE);
    const month = part("Interest on your $250 invoice is $3.75 for each month it is late.", [a], LATE);
    expect(await run(q, "2026-12-31", say(refused), say(month))).toMatchObject({ lost: "amount", told: ["amount"], dropped: 1 });
  });
  it("two dates that differ only in the month are two dates", async () => {
    const q = "my repair was on 20 December 2026, until when do you keep the statement", KEPT = "A statement of a repair is kept for 6 months";
    const until = (day: string, gives: string) => [{ do: "+", figures: [{ is: day, from: "20 December 2026" }, { is: "6 months", from: "6 months" }], gives }];
    const refused = part("The statement of your repair is kept until 20 June 2027, and after that for 9 years.", until("20 December 2026", "20 June 2027"), KEPT);
    const other = part("The statement of your repair is kept until 20 December 2027.", [{ do: "+", figures: [{ is: "20 December 2026", from: "20 December 2026" }, { is: "1 year", from: "20 December 2026" }], gives: "20 December 2027" }], KEPT);
    const again = part("Your repair's statement is kept until 20 June 2027.", until("20 December 2026", "20 June 2027"), KEPT);
    expect(await run(q, "2026-12-31", say(refused), say(again))).toMatchObject({ retry: "fixed", told: [] });
    const half = part("The statement of your repair from 20 December 2026 is kept for 6 months, so into 2027.", [{ do: "+", figures: [{ is: "December 2026", from: "20 December 2026" }, { is: "6 months", from: "6 months" }], gives: "June 2027" }], KEPT);
    expect((await run(q, "2026-12-31", say(refused), say(half))).told).toEqual(["date"]);
    expect((await run(q, "2026-12-31", say(refused), say(other))).told).toEqual(["date"]);
  });
  it("a result that the check itself refused may come back as another one, in much the same words", async () => {
    const wrong = part("One hour of labour on a standard visit comes to $57.50, plus any parts.", [HALF, { ...LABOUR, gives: "$57.50" }], INCLUDED, RATE), right = part("One hour of labour on a standard visit comes to $47.50, plus any parts.", [HALF, LABOUR], INCLUDED, RATE);
    expect(await run("What do I pay if the repair takes an hour on a weekday?", "2026-12-31", say(wrong), say(right))).toMatchObject({ retry: "fixed", told: [], dropped: 0 });
  });
});
