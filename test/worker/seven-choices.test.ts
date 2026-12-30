import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { ask, call, makeDeps, refusalJson, resetDb, scriptedChat } from "./helpers.ts";

// The seven choices agreed on 2026-12-30, server side.
beforeEach(resetDb);
const SID = "visitor-session-0001";
type Body = { status: string; message?: string; safety?: { text: string; also?: { lang: string; text: string } } | null; handed_off?: boolean };
const body = async (r: Response) => (await r.json()) as Body;
const NOW = "If this is happening now, get safe first, then call your local emergency number.";
const german = "Wenn Sie in Gefahr sind, verlassen Sie das Gebäude und rufen Sie den Notruf.";

describe("1. danger: what to do comes first, and nothing says that a demo told somebody", () => {
  it("the words for the visitor and the ones on the card", async () => {
    const r = await body(await ask(await makeDeps(), "I smell gas", { session: SID }));
    expect(r).toMatchObject({ status: "handoff", message: NOW, handed_off: true });
    const { results } = await env.DB.prepare("SELECT conversation FROM hand_offs").all<{ conversation: string }>();
    expect(results[0]!.conversation).toContain(NOW);
    expect(results[0]!.conversation).not.toContain("I'll also pass this");
  });
});

describe("2. one line below the company's own, in the visitor's language", () => {
  const danger = JSON.stringify({ helps: [], status: "handoff", parts: [], missing: "", partial: false, reason: "danger" });
  it("on every road a safety line can take: at once, from the model, beside an ordinary reply, before the reply, and when the model is down or the day is used up", async () => {
    const q = "der Trockner brennt", want = { ...company.safety.danger, also: { lang: "de", text: german } };
    const model = (say: string | Error) => makeDeps({ chat: scriptedChat("fake:main", say) });
    expect((await body(await ask(await model(refusalJson), q, { session: SID }))).safety).toEqual(want);
    expect((await body(await ask(await model(danger), q, { session: SID }))).safety).toEqual(want);
    expect((await body(await ask(await model(new Error("down")), q, { session: SID }))).safety).toEqual(want);
    expect((await body(await ask(await model(refusalJson), q, { session: SID, env: { DEMO_DAILY_NEURON_CAP: "0" } }))).safety).toEqual(want);
    expect((await body(await call(await makeDeps(), "POST", "/api/safety", { body: { question: q } }))).safety).toEqual(want);
  });
  it("English stays as it was: the company's line and nothing else", async () => {
    expect((await body(await ask(await makeDeps(), "I smell gas, come asap", { session: SID }))).safety).toEqual(company.safety.danger);
  });
});
