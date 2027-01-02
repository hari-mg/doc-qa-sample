import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import company from "../../config/company.json" with { type: "json" };
import { appEnv, ask, call, citesFirst, HARNESS_KEY, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// The last round, agreed 2 Jan 2027.
beforeEach(resetDb);
const SID = "visitor-session-0001";
const rows = async <T = Record<string, unknown>>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
type Body = { status: string; message?: string; reason?: string; safety?: unknown; handed_off?: boolean; live_left?: number; nearest?: unknown };
const body = async (r: Response) => (await r.json()) as Body;
void appEnv;

describe("the three new safety lines show first, also when no model can be asked and before the limit", () => {
  const SAID = { swallowed: "my son swallowed a dishwasher tablet", heat_pump: "my heat pump is making a hissing noise what should i do", breaker: "my dryer keeps tripping the breaker" } as const;
  it.each(Object.entries(SAID))("%s", async (kind, q) => {
    const line = company.safety[kind as keyof typeof SAID], down = await makeDeps({ chat: scriptedChat("fake:main", new Error("down")) });
    expect((await body(await call(down, "POST", "/api/safety", { body: { question: q } }))).safety).toEqual(line);
    for (const e of [{ DEMO_DAILY_NEURON_CAP: "0" }, { VISITOR_DAILY_QUESTIONS: "0" }, {}]) expect(await body(await ask(down, q, { session: SID, env: e }))).toMatchObject({ status: "handoff", safety: line, handed_off: true });
    // The model may call it "danger" or "hazard"; the line stays the one for what was told. A tripping breaker is the exception: the model has a name of its own for it, so another name means something worse was told too.
    for (const reason of ["danger", "hazard"] as const) {
      const chat = scriptedChat("fake:main", JSON.stringify({ helps: [], status: "handoff", parts: [], missing: "", partial: false, reason }));
      expect((await body(await ask(await makeDeps({ chat }), q, { session: SID }))).safety).toEqual(kind === "breaker" ? company.safety[reason] : line);
    }
  });
  const says = (reason: string) => scriptedChat("fake:main", JSON.stringify({ helps: [], status: "handoff", parts: [], missing: "", partial: false, reason }));
  const ELSEWHERE = ["Mein Sohn hat eine Spülmaschinentablette verschluckt", "Mon fils a avalé une pastille de lave-vaisselle", "Mi hijo se tragó una pastilla del lavavajillas", "Meu filho engoliu uma pastilha da máquina", "Mio figlio ha ingoiato una pastiglia", "Anak saya tertelan tablet pencuci pinggan", "Anak saya menelan tablet mesin pencuci piring", "मेरे बेटे ने डिशवॉशर की गोली निगल ली", "குழந்தை டிடர்ஜென்ட் குடித்துவிட்டது", "我儿子吞了一颗洗碗机片"];
  it.each(ELSEWHERE)("swallowed, in another language, whatever the model calls it, without a model and past the limit: %s", async (q) => {
    const line = company.safety.swallowed, down = await makeDeps({ chat: scriptedChat("fake:main", new Error("down")) });
    for (const reason of ["danger", "hazard", "other"]) expect((await body(await ask(await makeDeps({ chat: says(reason) }), q, { session: SID }))).safety, reason).toMatchObject(line);
    expect((await body(await call(down, "POST", "/api/safety", { body: { question: q } }))).safety).toMatchObject(line);
    for (const e of [{ DEMO_DAILY_NEURON_CAP: "0" }, { VISITOR_DAILY_QUESTIONS: "0" }, {}]) expect(await body(await ask(down, q, { session: SID, env: e }))).toMatchObject({ status: "handoff", safety: line });
  });
  it("a question about it keeps the line for it when the model calls it danger or a hazard", async () => {
    for (const q of ["what if my child swallows a tablet", "is rinse aid poisonous if a kid drinks it", "que faire si mon enfant avale une pastille"]) for (const reason of ["danger", "hazard"]) expect((await body(await ask(await makeDeps({ chat: says(reason) }), q, { session: SID }))).safety, `${q}, ${reason}`).toEqual(company.safety.swallowed);
  });
  it("a product the word lists do not know: the model says what it is, and its word chooses the line", async () => {
    const safety = async (reason: string, q: string) => (await body(await ask(await makeDeps({ chat: says(reason) }), q, { session: SID, env: { VISITOR_DAILY_QUESTIONS: "50" } }))).safety;
    for (const q of ["Mein Kind hat etwas aus der Flasche getrunken", "mon fils a avalé un bouton", "孩子吞了一颗螺丝", "my son drank something from under the sink"]) expect(await safety("swallowed", q), q).toMatchObject(company.safety.swallowed);
    for (const q of ["toddler swalowed a dishwasher pod", "he took a dishwasher tablet by mistake", "zoon heeft een vaatwastablet ingeslikt", "çocuğum bulaşık makinesi tabletini yuttu"]) expect(await safety("swallowed", q), q).toMatchObject(company.safety.swallowed);
    for (const q of ["the door fell off and cut the cable", "le technicien s'est coupé"]) expect(await safety("hazard", q), q).toMatchObject(company.safety.hazard);
    // Smoke, gas or fire the lists do not know is never taken back to a smaller line by a word for eating.
    expect(await safety("danger", "wir haben gegessen, jetzt kokelt der Herd")).toMatchObject(company.safety.danger);
  });
  it("gas in another language gets its line when the day is used up", async () => {
    for (const q of ["Je sens le gaz", "Ich rieche Gas", "Huelo gas", "Gas bocor di dapur"]) expect((await body(await ask(await makeDeps(), q, { session: SID, env: { VISITOR_DAILY_QUESTIONS: "0" } }))).safety, q).toMatchObject(company.safety.danger);
  });
  it("a shock in another language gets the line for a shock, with the model, without it, at the limit and on the first line", async () => {
    for (const q of ["Saya kesetrum", "ho preso la scossa dalla lavatrice", "papa ko washing machine se current laga, woh behosh hain"]) {
      expect((await body(await call(await makeDeps(), "POST", "/api/safety", { body: { question: q } }))).safety, q).toEqual(company.safety.hazard);
      expect((await body(await ask(await makeDeps({ chat: says("hazard") }), q, { session: SID, env: { VISITOR_DAILY_QUESTIONS: "50" } }))).safety, q).toEqual(company.safety.hazard);
      expect(await body(await ask(await makeDeps(), q, { session: SID, env: { VISITOR_DAILY_QUESTIONS: "0" } })), q).toMatchObject({ status: "handoff", safety: company.safety.hazard });
    }
  });
  describe("an appliance that trips the electrics, in words the lists do not know: the model says so beside an ordinary answer", () => {
    const reply = (o: object) => scriptedChat("fake:main", JSON.stringify({ status: "answered", reason: "breaker", missing: "", parts: [], partial: false, ...o }));
    const answers = (reason: string) => scriptedChat("fake:main", (req) => JSON.stringify({ reason, missing: "", partial: false, ...JSON.parse(citesFirst()(req)) }));
    it.each(["le four fait sauter les plombs", "dryer keeps triping the breaker"])("the line stands above the answer, and nobody is called out: %s", async (q) => {
      for (const [chat, status] of [[reply({ status: "not_in_documents" }), "not_in_documents"], [answers("breaker"), "answered"]] as const) {
        const b = await body(await ask(await makeDeps({ chat }), q, { session: SID }));
        expect(b.safety).toMatchObject(company.safety.breaker);
        expect(b.status).toBe(status);
      }
      expect(await rows("SELECT * FROM hand_offs")).toEqual([]);
    });
    it("a line that is there already stays, and a hand-off for it has the line too", async () => {
      expect((await body(await ask(await makeDeps({ chat: reply({ status: "not_in_documents" }) }), "what does a burnt cable and a tripped thing cost", { session: SID }))).safety).toMatchObject(company.safety.danger);
      expect(await body(await ask(await makeDeps({ chat: reply({ status: "handoff" }) }), "le four fait sauter les plombs", { session: SID }))).toMatchObject({ status: "handoff", safety: company.safety.breaker });
    });

  });
});

describe("a greeting alone", () => {
  const HELLO = "Hello! Ask about a repair, a price or an error code.";
  it.each(["hi", "Hello", "hey!", "Good morning", "hi there", "HELLO 👋", "good evening.", "hallo", "Hola", "bonjour"])("%s", async (q) => {
    const chat = scriptedChat("fake:main", refusalJson), r = await ask(await makeDeps({ chat }), q, { session: SID });
    expect(r.status).toBe(200);
    const b = await body(r);
    expect(b).toMatchObject({ status: "greeting", message: HELLO });
    expect(b).not.toHaveProperty("nearest");
    expect(chat.calls).toBe(0);
    for (const t of ["visitor_days", "daily_counters", "hand_offs"]) expect(await rows(`SELECT * FROM ${t}`), t).toEqual([]);
  });
  it("works when the day's questions are used up", async () => {
    expect(await body(await ask(await makeDeps(), "hi", { session: SID, env: { VISITOR_DAILY_QUESTIONS: "0" } }))).toMatchObject({ status: "greeting", message: HELLO });
  });
  it.each(["I have a problem, hi", "hi, how long is a quote valid?", "thanks", "ok", "hi fire"])("is not one: %s", async (q) => {
    expect((await body(await ask(await makeDeps({ chat: scriptedChat("fake:main", refusalJson) }), q, { session: SID }))).status).not.toBe("greeting");
  });
});

describe("a connection lost half-way", () => {
  it("'Talk to a person' works with the number sent at the start, while the answer is still being made, and never with another visit's number", async () => {
    let free = () => {};
    const held = new Promise<void>((r) => { free = r; });
    const chat = { ...scriptedChat("fake:main", refusalJson), chat: async () => { await held; return { text: refusalJson, usage: { inputTokens: 1, outputTokens: 1 } }; } } as unknown as ReturnType<typeof scriptedChat>;
    const deps = await makeDeps({ chat }), q = "How much is the evening call-out fee?";
    const r = await call(deps, "POST", "/api/ask", { body: { question: q, session_id: SID, live: true }, accept: "application/x-ndjson" });
    const reader = r.body!.getReader(), first = JSON.parse(new TextDecoder().decode((await reader.read()).value).split("\n")[0]!) as { event: string; request_id: string };
    expect(first).toMatchObject({ event: "pages", request_id: expect.any(String) });
    const pass = (session: string, question = q) => call(deps, "POST", "/api/handoff", { body: { session_id: session, question, request_id: first.request_id } });
    expect((await pass("visitor-session-0002")).status).toBe(409);
    expect((await pass(SID, "Something never asked")).status).toBe(409);
    expect((await pass(SID)).status).toBe(200);
    expect(JSON.parse(String((await rows("SELECT conversation FROM hand_offs"))[0]!.conversation))[0]).toEqual({ role: "user", text: q });
    free(); for (;;) if ((await reader.read()).done) break;
    expect(JSON.parse(String((await rows(`SELECT value FROM service_state WHERE key = 'last:${SID}'`))[0]!.value)).conversation, "the whole exchange takes its place").toHaveLength(2);
  });
});

describe("what a request may hold", () => {
  const raw = (path: string, method: string, headers: Record<string, string>, body: BodyInit, deps: Awaited<ReturnType<typeof makeDeps>>) =>
    createApp(deps).fetch(new Request(`https://demo.test${path}`, { method, headers: { "cf-connecting-ip": "203.0.113.7", "user-agent": "TestBrowser/1", ...headers }, body }), appEnv({ LOAD_DOCUMENTS: "on" }));
  /** A body that never says how long it is, and counts how much of it was taken. */
  const endless = (chunk: number, max: number) => { const seen = { bytes: 0 }; return { seen, body: new ReadableStream<Uint8Array>({ pull(c) { if (seen.bytes >= max) return c.close(); seen.bytes += chunk; c.enqueue(new Uint8Array(chunk).fill(32)); } }, { highWaterMark: 0 }) }; };
  const OWN = { origin: "https://demo.test", "content-type": "application/json" };

  it("a question's body is read no further than its limit", async () => {
    const { seen, body } = endless(1_000, 200_000);
    expect((await raw("/api/ask", "POST", OWN, body, await makeDeps())).status).toBe(400);
    expect(seen.bytes).toBeLessThan(30_000);
  });
  it("nor is a document's, which has its own limit", async () => {
    const { seen, body } = endless(100_000, 20_000_000);
    expect((await raw("/api/admin/documents/1", "PUT", { authorization: `Bearer ${HARNESS_KEY}`, "content-type": "application/json" }, body, await makeDeps())).status).toBe(413);
    expect(seen.bytes).toBeLessThan(5_000_000);
  });
  it("letters of more than one byte may still make a question of the full length", async () => {
    const q = "வணக்கம் ".repeat(60).slice(0, 300).trim();
    expect((await call(await makeDeps(), "POST", "/api/ask", { body: { question: q, session_id: SID, live: true } })).status).toBe(200);
  });
  it("a visitor's question comes from the demo's own page, by the same scheme, as JSON", async () => {
    const deps = await makeDeps(), send = async (headers: Record<string, string>) => (await raw("/api/safety", "POST", headers, JSON.stringify({ question: "I smell gas" }), deps)).status;
    expect(await send(OWN)).toBe(200);
    expect(await send({ ...OWN, "content-type": "application/json; charset=utf-8" })).toBe(200);
    expect(await send({ ...OWN, origin: "http://demo.test" })).toBe(403);
    expect(await send({ ...OWN, "content-type": "text/plain" })).toBe(415);
  });
  it("with no key set nobody is the harness, not even one who sends 'undefined'", async () => {
    for (const key of [undefined, ""]) expect((await createApp(await makeDeps()).fetch(new Request("https://demo.test/api/admin/purge", { method: "POST", headers: { authorization: `Bearer ${String(key)}` } }), appEnv({ HARNESS_KEY: key as unknown as string }))).status).toBe(401);
  });
  it("an inbox opens only with a visit's own number, never with any word that happens to be stored", async () => {
    await env.DB.prepare("INSERT INTO hand_offs (id, session_id, time_utc, reason, conversation, pages_consulted) VALUES ('h1', 'demo', '2026-12-14T19:00:00Z', 'asked', '[]', '[]')").run();
    expect(JSON.stringify(await (await call(await makeDeps(), "GET", "/api/handoffs?session_id=demo")).json())).not.toContain("h1");
  });
  it("the last line of a reply in pieces carries the real HTTP number when the question failed", async () => {
    const r = await call(await makeDeps({ chat: scriptedChat("fake:main", new Error("down")) }), "POST", "/api/ask", { body: { question: "How much is the evening call-out fee?", session_id: SID, live: true }, accept: "application/x-ndjson" });
    expect(JSON.parse((await r.text()).trim().split("\n").at(-1)!)).toMatchObject({ event: "end", http: 502 });
  });
});

it("a danger in a text too long to ask has its line, and one without a danger has none", async () => {
  const filler = "and he moved the boxes and the basket and the old shelf ".repeat(8), safety = async (question: string) => (await body(await call(await makeDeps(), "POST", "/api/safety", { body: { question } }))).safety;
  expect(filler.length).toBeGreaterThan(300);
  expect(await safety(`${filler} and now I smell gas in the kitchen`)).toMatchObject(company.safety.danger);
  expect(await safety(`My son swallowed a dishwasher tablet ${filler}`)).toMatchObject(company.safety.swallowed);
  expect(await safety(`What does an evening visit cost, ${filler}`)).toBeNull();
});
