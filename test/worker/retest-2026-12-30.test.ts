import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { ModelGone, Timeout } from "../../src/errors.ts";
import type { ChatModel } from "../../src/ports/model.ts";
import { purgeExpired } from "../../src/retention.ts";
import { createApp } from "../../src/app.ts";
import { answerJson, appEnv, ask, asked, call, citesFirst, HARNESS_KEY, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// The server side of the retest of 2026-12-30. Each number is a row's.
beforeEach(resetDb);
const SID = "visitor-session-0001";
const QUESTION = "How long is the labour warranty on a repair?";
const rows = async <T = Record<string, unknown>>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
type Body = { status: string; message?: string; parts: { text: string; citations: { quote: string }[] }[]; dropped: number; safety?: { page: number }; handed_off?: boolean; paused?: boolean; busy?: boolean; back_at?: string; live_left?: number; request_id: string; retry?: string };
const body = async (r: Response) => (await r.json()) as Body;
const prompts = () => { const seen: string[] = []; return { seen, chat: scriptedChat("fake:main", (req) => { seen.push(req.messages[0]!.content); return refusalJson; }) }; };
const documentsIn = (prompt: string) => [...prompt.matchAll(/^\[C\d+\] (.+?), page \d+\./gm)].map((m) => m[1]!);

describe("30, 31: every passage says which document and which case it is for", () => {
  it("the model gets the rules of both years, each with the repairs it is for, and today's date", async () => {
    const { seen, chat } = prompts(), deps = await makeDeps({ chat });
    await ask(deps, "a repair you did in 2025 broke again, how many days do I have to report it under the warranty?");
    await ask(deps, "how many days do I have to report a fault under the warranty?");
    for (const documents of seen.map(documentsIn)) expect(documents.join()).toMatch(/version 2.*version 3|version 3.*version 2/);
    expect(seen[0]).toMatch(/Only for: repairs completed from 1 January 2025 to 31 December 2025\./);
    expect(seen[0]).toContain("Today is 14 December 2026.");
  });
  it("a passage of a manual says which machine it is for", async () => {
    const { seen, chat } = prompts();
    await ask(await makeDeps({ chat }), "washer shows E24");
    expect(seen[0]).toMatch(/Only for: the DW-400 dishwasher\./);
  });
  it("the working-model runs get the same passages, the same day and the same second check as visitors", async () => {
    const r = await (await call(await makeDeps(), "POST", "/api/retrieve", { harness: true, env: { SECOND_CHECK: "on" }, body: { question: "warranty on a repair you did in 2025" } })).json() as { chunks: { title?: string }[]; today: string; second_check: boolean };
    expect(r.chunks.map((c) => c.title).join()).toMatch(/version 2/);
    expect(r).toMatchObject({ today: "2026-12-14T19:00:00.000Z", second_check: true });
  });
});

describe("32: the second check", () => {
  /** Answers the question from its first passage; as the second reader it says `verdict` to every point. */
  const twoRoles = (verdict: "yes" | "no" | Error) => scriptedChat("fake:main", (req) => (/You check points/.test(req.system) ? (verdict instanceof Error ? verdict : JSON.stringify({ points: [{ n: 1, rule_for: "another case", customer: "", verdict }] })) : citesFirst()(req)), { inputTokens: 1000, outputTokens: 100 });
  const on = { env: { SECOND_CHECK: "on" } };
  it("is off unless the setting is on", async () => {
    const chat = twoRoles("no");
    expect((await body(await ask(await makeDeps({ chat }), QUESTION))).status).toBe("answered");
    expect(chat.calls).toBe(1);
  });
  it("a point it refuses is tried once more, then left out; what it accepts is shown; every call is charged", async () => {
    const no = twoRoles("no"), r = await body(await ask(await makeDeps({ chat: no }), QUESTION, on));
    expect(r).toMatchObject({ status: "unchecked", parts: [] });
    expect(no.calls).toBe(4); // answer, check, answer again, check again
    const spent = (await rows<{ neurons: number }>("SELECT neurons FROM daily_counters WHERE bucket = 'demo'"))[0]!.neurons;
    await resetDb();
    const yes = twoRoles("yes");
    expect((await body(await ask(await makeDeps({ chat: yes }), QUESTION, on))).status).toBe("answered");
    expect(yes.calls).toBe(2);
    expect(spent).toBeGreaterThan(1.8 * (await rows<{ neurons: number }>("SELECT neurons FROM daily_counters WHERE bucket = 'demo'"))[0]!.neurons);
  });
  it("when it cannot be had, what the code has checked still stands", async () => {
    expect((await body(await ask(await makeDeps({ chat: twoRoles(new Timeout("slow")) }), QUESTION, on))).status).toBe("answered");
  });
});

describe("24: any danger word brings the safety line, with the answer below it", () => {
  const Q = "is a burning smell from my dishwasher covered under warranty";
  it("the model answers, and the line stays above its answer; nothing is passed on by itself", async () => {
    const chat = scriptedChat("fake:main", citesFirst());
    const r = await body(await ask(await makeDeps({ chat }), Q, { session: SID }));
    expect(r).toMatchObject({ status: "answered", safety: company.safety.danger });
    expect(r.parts).toHaveLength(1);
    expect(await rows("SELECT id FROM hand_offs")).toEqual([]);
  });
  it("the page can ask for the line alone: at once, with no model, no count and no row", async () => {
    const chat = scriptedChat("fake:main", refusalJson), deps = await makeDeps({ chat });
    const line = async (question: unknown) => ((await (await call(deps, "POST", "/api/safety", { body: { question } })).json()) as { safety: unknown }).safety;
    expect(await line("der Trockner brennt")).toMatchObject(company.safety.danger);
    expect(await line("la cocina está inundada")).toMatchObject(company.safety.flood);
    expect(await line("how long is a quote valid")).toBeNull();
    expect(await line(7)).toBeNull();
    expect((await call(deps, "POST", "/api/safety", { origin: "https://other.test", body: { question: Q } })).status).toBe(403);
    expect(chat.calls).toBe(0);
    for (const t of ["answer_log", "visitor_days", "daily_counters"]) expect(await rows(`SELECT * FROM ${t}`), t).toEqual([]);
  });
});

describe("48: a danger told in a language the lists do not hold", () => {
  const rests = (word: RegExp) => scriptedChat("fake:main", (req) => {
    const m = [...req.messages[0]!.content.matchAll(/\[(C\d+)\]([\s\S]*?)<\/excerpt>/g)].find((x) => word.test(x[2]!));
    return m ? answerJson("Verlaat het gebouw.", m[1]!, word.exec(m[2]!)![0]) : refusalJson;
  });
  it("an answer that rests on the company's own danger rule brings the safety line, whatever the language of the question", async () => {
    const chat = rests(/leave the building and contact the gas utility/), r = await body(await ask(await makeDeps({ chat }), "het ruikt vreemd, contact utility technician wait building", { session: SID }));
    expect(r).toMatchObject({ status: "answered", safety: company.safety.danger });
  });
  it("any other answer does not", async () => {
    const r = await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", citesFirst()) }), QUESTION, { session: SID }));
    expect(r.status).toBe("answered");
    expect(r.safety).toBeUndefined();
  });
});

describe("34: right answers are no longer held back without need", () => {
  it("a phone number the company has listed is passed on, one it has not listed is not", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", (req) => { const m = /\[(C\d+)\][^\n]*\n([^\n]*)/.exec(req.messages[0]!.content)!; return answerJson("Call 555-0142-778.", m[1]!, m[2]!.slice(0, 40)); }) });
    expect((await body(await ask(deps, QUESTION, { ip: "198.51.100.1" }))).status).toBe("unchecked");
    expect((await body(await ask(deps, QUESTION, { ip: "198.51.100.2", env: { COMPANY_CONTACTS: "555-0142-778" } }))).status).toBe("answered");
  });
});

describe("35: a rush is not 'used up'", () => {
  it("while questions are being answered the rest are told to try again, and the day is only used up when it was spent", async () => {
    let release!: () => void; const gate = new Promise<void>((r) => (release = r));
    const chat: ChatModel = { id: "fake:main", chat: async () => { await gate; return { text: refusalJson, usage: { inputTokens: 2800, outputTokens: 350 }, latencyMs: 1 }; } };
    const deps = await makeDeps({ chat });
    const all = Promise.all(Array.from({ length: 60 }, (_, i) => ask(deps, QUESTION, { ip: `198.51.100.${i + 1}` })));
    setTimeout(release, 1_500);
    const res = await all, refused = await Promise.all(res.filter((r) => r.status === 503).map(body));
    expect(refused.length).toBeGreaterThan(20);
    for (const r of refused) { expect(r).toMatchObject({ busy: true, message: "Many people are asking right now. Try again in a moment." }); expect(r.back_at).toBeUndefined(); expect(r.paused).toBeUndefined(); }
    expect(((await (await call(deps, "GET", "/api/status")).json()) as { state: string }).state).toBe("ok");
    expect((await rows<{ neurons: number }>("SELECT neurons FROM daily_counters WHERE bucket LIKE 'held%'"))[0]!.neurons).toBeCloseTo(0, 5);
    // The questions that were turned away cost their visitors nothing.
    expect((await rows<{ n: number }>("SELECT COALESCE(SUM(questions), 0) AS n FROM visitor_days WHERE visitor_hash NOT LIKE 'visit:%'"))[0]!.n).toBe(60 - refused.length);
    expect(await body(await ask(deps, QUESTION, { ip: "203.0.113.200", env: { DEMO_DAILY_NEURON_CAP: "100" } }))).toMatchObject({ paused: true });
  });
});

describe("42: hand-offs", () => {
  const hand = (deps: Awaited<ReturnType<typeof makeDeps>>, b: object, o = {}) => call(deps, "POST", "/api/handoff", { ...o, body: { session_id: SID, ...b } });
  it("only a question that was asked here can be passed on, in the words it was asked in", async () => {
    const deps = await makeDeps(), q = await asked("Can I change my booking to Friday?");
    expect((await hand(deps, { question: "made up" })).status).toBe(409);
    expect((await hand(deps, { question: "made up", request_id: q.request_id })).status).toBe(409);
    expect((await hand(deps, { question: q.question, request_id: crypto.randomUUID() })).status).toBe(409);
    expect(await rows("SELECT id FROM hand_offs")).toEqual([]);
    expect((await hand(deps, q)).status).toBe(200);
  });
  it("the same hand-off twice is one card and one message to the team, also at the same moment", async () => {
    const sent: unknown[] = [], e = { env: { HANDOFF_OUTLETS: "email", HANDOFF_EMAIL_TO: "team@client.example", HANDOFF_EMAIL_FROM: "a@client.example", EMAIL: { send: async (m: unknown) => { sent.push(m); } } } };
    const deps = await makeDeps(), q = await asked("Can I change my booking to Friday?");
    const first = (await (await hand(deps, q, e)).json()) as { card: { id: string } }, second = (await (await hand(deps, q, e)).json()) as { card: { id: string } };
    expect(second.card.id).toBe(first.card.id);
    expect(sent).toHaveLength(1);
    const p = await asked("Another question");
    expect((await Promise.all([1, 2, 3, 4].map(() => hand(deps, p, e)))).map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await rows("SELECT id FROM hand_offs")).toHaveLength(2);
    expect(sent).toHaveLength(2);
  });
  it("when the day's hand-offs are full, an urgent one still goes through", async () => {
    const deps = await makeDeps(), e = { env: { HANDOFF_DAILY_CAP: "2" } };
    for (let i = 0; i < 4; i++) await hand(deps, await asked(`Question ${i}`), { ...e, ip: `198.51.100.${i + 1}` });
    expect(await rows("SELECT id FROM hand_offs")).toHaveLength(2);
    expect(await body(await ask(deps, "I smell gas", { ...e, ip: "203.0.113.50", session: "visitor-session-0009" }))).toMatchObject({ handed_off: true });
  });
});

describe("51: a danger report has counters of its own", () => {
  it("ten ordinary hand-offs from one browser do not stop the same visitor's danger report", async () => {
    const deps = await makeDeps(), s = { session: "visitor-session-0051", ip: "203.0.113.51" }, statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const question = `Ordinary question ${i}`, id = (await body(await ask(deps, question, { ...s, env: { VISITOR_DAILY_QUESTIONS: "50" } }))).request_id;
      statuses.push((await call(deps, "POST", "/api/handoff", { body: { session_id: s.session, question, request_id: id }, ip: s.ip })).status);
    }
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
    expect(await body(await ask(deps, "I smell gas", s))).toMatchObject({ handed_off: true });
  });
});

describe("43: the lines whose loss no test noticed", () => {
  it("the clean-up deletes old hand-offs and keeps new ones", async () => {
    const add = (id: string, at: string) => env.DB.prepare("INSERT INTO hand_offs (id, session_id, time_utc, reason, conversation, pages_consulted) VALUES (?, 's', ?, 'asked', '[]', '[]')").bind(id, at).run();
    await add("old", "2026-11-01T00:00:00.000Z"); await add("new", "2026-12-10T00:00:00.000Z");
    expect((await purgeExpired(env.DB, new Date("2026-12-14T19:00:00Z"))).handOffs).toBe(1);
    expect(await rows("SELECT id FROM hand_offs")).toEqual([{ id: "new" }]);
  });
  it("a key that is wrong in one letter, wherever it is, opens nothing", async () => {
    const deps = await makeDeps();
    const get = async (key: string) => (await createApp(deps).fetch(new Request("https://demo.test/api/log/none", { headers: { authorization: `Bearer ${key}` } }), appEnv())).status;
    expect(await get(HARNESS_KEY)).toBe(404); // the right key gets as far as "no such request"
    for (let i = 0; i < HARNESS_KEY.length; i++) expect(await get(`${HARNESS_KEY.slice(0, i)}#${HARNESS_KEY.slice(i + 1)}`), `letter ${i + 1}`).toBe(401);
  });
  it("a hand-off carries the exchange of its own question, never an earlier or later one's", async () => {
    const deps = await makeDeps({ chat: scriptedChat("fake:main", citesFirst("This is the second answer.")) });
    const one = await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", citesFirst("This is the first answer.")) }), QUESTION, { session: SID }));
    await ask(deps, "How long is a quote valid?", { session: SID });
    const { card } = (await (await call(deps, "POST", "/api/handoff", { body: { session_id: SID, question: QUESTION, request_id: one.request_id } })).json()) as { card: { conversation: { text: string }[] } };
    expect(JSON.stringify(card.conversation)).not.toContain("second answer");
    expect(card.conversation[0]!.text).toBe(QUESTION);
  });
});

// The independent review of these fixes, the same day. The numbers are its findings.
describe("found by the review of the fixes", () => {
  const usage = { inputTokens: 2800, outputTokens: 350 };
  const neurons = async (bucket: string) => (await rows<{ n: number }>(`SELECT COALESCE(SUM(neurons), 0) AS n FROM daily_counters WHERE bucket LIKE '${bucket}%'`))[0]!.n;
  it("6: a question without an answer is given back, but one visitor cannot spend the whole day that way", async () => {
    const chat = scriptedChat("fake:main", "this is not JSON", usage), deps = await makeDeps({ chat });
    const codes: number[] = []; for (let i = 0; i < 20; i++) codes.push((await ask(deps, QUESTION)).status);
    expect(codes.at(-1)).toBe(429);
    expect(codes.filter((c) => c === 502)).toHaveLength(8); // three given back, then the five of the day
    expect((await ask(deps, QUESTION, { ip: "198.51.100.77" })).status).toBe(502); // the next visitor still gets a try
  });
  it("7: what a question set aside and never settled comes back after ten minutes", async () => {
    let at = new Date("2026-12-14T10:00:00Z");
    const never: ChatModel = { id: "fake:main", chat: () => new Promise(() => {}) };
    const deps = await makeDeps({ chat: never, now: () => at });
    for (let i = 0; i < 60; i++) void ask(deps, QUESTION, { ip: `198.51.100.${i + 1}` });
    await vi.waitFor(async () => expect(await neurons("held")).toBeGreaterThan(1_200), { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 300));
    // A few of the 60 gave their place back when their search came on top. Two more, one after the other, and the day of 1,500 has no room for another (about 73).
    for (const full of [1_350, 1_428]) {
      void ask(deps, QUESTION, { ip: `198.51.101.${full % 200}` });
      await vi.waitFor(async () => expect(await neurons("held")).toBeGreaterThan(full), { timeout: 10_000 });
    }
    await new Promise((r) => setTimeout(r, 300));
    const live = { ...deps, chat: scriptedChat("fake:main", refusalJson, usage) };
    at = new Date("2026-12-14T10:01:00Z");
    expect(await body(await ask(live, QUESTION, { ip: "203.0.113.1" }))).toMatchObject({ busy: true });
    at = new Date("2026-12-14T10:11:00Z");
    expect((await ask(live, QUESTION, { ip: "203.0.113.2" })).status).toBe(200);
    expect(await neurons("held")).toBeCloseTo(0, 5);
    expect(await neurons("demo")).toBeLessThan(100);
  }, 30_000);
  it("8: the same danger reported again and again is one card, and is always said to be passed on", async () => {
    const deps = await makeDeps(), said: unknown[] = [];
    for (let i = 0; i < 12; i++) said.push((await body(await ask(deps, "I smell gas", { session: SID }))).handed_off);
    expect(said).toEqual(Array(12).fill(true));
    expect(await rows("SELECT id FROM hand_offs")).toHaveLength(1);
  });
  it("9: a price question with a danger word in it pages nobody when no model can be asked; the line still shows", async () => {
    const r = await ask(await makeDeps(), "what does it cost to replace a burnt cable", { session: SID, env: { VISITOR_DAILY_QUESTIONS: "0" } });
    expect(r.status).toBe(429);
    expect(await body(r)).toMatchObject({ safety: company.safety.danger, live_left: 0 });
    expect(await rows("SELECT id FROM hand_offs")).toEqual([]);
    expect(await body(await ask(await makeDeps(), "der Trockner brennt", { session: SID, env: { VISITOR_DAILY_QUESTIONS: "0" } }))).toMatchObject({ handed_off: true });
  });
  it("13: the answer is credited to the model that wrote it, not to the one that checked it", async () => {
    let calls = 0;
    const chat = scriptedChat("fake:main", (req) => (calls++ === 0 ? citesFirst()(req) : new Timeout("slow")));
    const standbyChat = scriptedChat("fake:backup", JSON.stringify({ points: [{ n: 1, rule_for: "", customer: "", verdict: "yes" }] }));
    const answers = scriptedChat("fake:main", (req) => (/You check points/.test(req.system) ? new ModelGone("switched off") : citesFirst()(req)));
    expect(await body(await ask(await makeDeps({ chat: answers, standbyChat }), QUESTION, { env: { SECOND_CHECK: "on" } }))).toMatchObject({ status: "answered", model: "fake:main" });
    expect(standbyChat.calls).toBe(1);
    expect(chat.calls).toBe(0);
  });
  it("14: the company's own list of numbers counts, what is set aside is not 'used up', and it is not counted twice against the account", async () => {
    const listed = company.contacts[0];
    if (listed) {
      const deps = await makeDeps({ chat: scriptedChat("fake:main", citesFirst(`Contact ${listed}.`)) });
      expect((await body(await ask(deps, QUESTION))).status).toBe("answered");
    }
    await resetDb();
    const minute = "19:00";
    await env.DB.batch([env.DB.prepare("INSERT INTO daily_counters VALUES ('2026-12-14', 'demo', 1490, 0)"), env.DB.prepare(`INSERT INTO daily_counters VALUES ('2026-12-14', 'held:${minute}', 1400, 0)`)]);
    expect(((await (await call(await makeDeps(), "GET", "/api/status")).json()) as { state: string }).state).toBe("ok");
    // 1,490 of its own, 500 in reserve and 1,500 for the others leave room in a pool of 3,700 for one more scoring call only when the 1,400 is not added again.
    expect((await ask(await makeDeps(), QUESTION, { harness: true, env: { ACCOUNT_POOL_NEURONS: "3700" } })).status).toBe(200);
  });
  it("14: examples handed over by a tap have a total of their own", async () => {
    const deps = await makeDeps(), e = { env: { HANDOFF_DAILY_CAP: "1" } };
    const item = ((await (await call(deps, "GET", "/api/examples")).json()) as { groups: { items: { id: string; saved: { status: string } }[] }[] }).groups.flatMap((g) => g.items).find((i) => i.saved.status === "handoff")!;
    expect((await call(deps, "POST", "/api/handoff", { ...e, body: { session_id: SID, example_id: item.id } })).status).toBe(200);
    expect((await call(deps, "POST", "/api/handoff", { ...e, body: { session_id: SID, ...(await asked("Can I change my booking to Friday?")) } })).status).toBe(200);
  });
});
