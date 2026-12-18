import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOutlets, inboxFor, type HandOffCard } from "../../src/handoff.ts";

const card = (id: string, session: string): HandOffCard => ({
  id, session_id: session, time_utc: "2026-12-14T10:00:00Z", reason: "asked",
  conversation: [{ role: "user", text: "I want to talk to a person" }, { role: "assistant", text: "I'll pass this to the support team." }], pages_consulted: ["d13:p2"],
});

describe("Staff inbox (demo) (SPEC 3.3: a visitor sees only their own hand-offs, plus labelled examples)", () => {
  const all = [card("h1", "A"), card("h2", "B"), card("h3", "A")];
  it("returns only the caller's own cards", () => expect(inboxFor(all, "A").own.map((c) => c.id).sort()).toEqual(["h1", "h3"]));
  it("never returns another session's card, not even to a session with none", () => {
    const view = inboxFor(all, "C");
    expect(view.own).toEqual([]);
    expect(JSON.stringify(view)).not.toContain("h1");
  });
  it("always adds exactly three made-up example cards, each labelled Example", () => {
    const view = inboxFor(all, "A");
    expect(view.examples).toHaveLength(3);
    expect(view.examples.every((e) => e.label === "Example")).toBe(true);
  });
  it("what the inbox returns carries no personal fields: only id, session, time, reason, conversation and pages, even if a stored card had extras", () => {
    const stored = [{ ...card("h1", "A"), email: "x@example.test", phone: "0000", name: "N" } as HandOffCard];
    const view = inboxFor(stored, "A");
    const allowed = ["conversation", "id", "pages_consulted", "reason", "session_id", "time_utc"];
    for (const c of [...view.own, ...view.examples.map((e) => e.card)]) expect(Object.keys(c).sort(), c.id).toEqual(allowed);
    expect(JSON.stringify(view)).not.toMatch(/x@example\.test|0000/);
  });
});

describe("hand-off outlets (D-59: all three built and tested; only the inbox is on in the demo)", () => {
  const saved: HandOffCard[] = [];
  const store = { save: async (c: HandOffCard) => { saved.push(c); } };
  let server: Server;
  let received: unknown[] = [];
  let url = "";
  beforeAll(async () => {
    server = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { received.push(JSON.parse(b)); res.end("ok"); }); });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterAll(() => { server.close(); });

  it("with the demo's config only the inbox outlet exists", () => {
    expect(createOutlets({ outlets: ["inbox"] }, { store }).map((o) => o.name)).toEqual(["inbox"]);
  });
  it("the inbox outlet saves the card", async () => {
    const [inbox] = createOutlets({ outlets: ["inbox"] }, { store });
    await inbox!.deliver(card("h9", "A"));
    expect(saved.map((c) => c.id)).toContain("h9");
  });
  it("the webhook outlet posts the card as JSON to the receiver", async () => {
    const [hook] = createOutlets({ outlets: ["webhook"], webhookUrl: url }, { store });
    await hook!.deliver(card("h10", "A"));
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ id: "h10", reason: "asked", pages_consulted: ["d13:p2"] });
  });
  it("the email outlet hands a message with the card to the email binding", async () => {
    const sent: unknown[] = [];
    const [mail] = createOutlets({ outlets: ["email"], email: { send: async (m) => { sent.push(m); }, to: "inbox@client.example", from: "assistant@client.example" } }, { store });
    await mail!.deliver(card("h11", "A"));
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0])).toContain("I want to talk to a person");
  });
  it("refuses to create an outlet that is switched on without its settings", () => {
    expect(() => createOutlets({ outlets: ["webhook"] }, { store })).toThrow(/webhook/i);
    expect(() => createOutlets({ outlets: ["email"] }, { store })).toThrow(/email/i);
  });
});
