// Hand-off outlets (SPEC 3.3, D-59): the demo inbox is the only one switched on in the demo; email and webhook are built and tested with fakes.
export type HandOffCard = { id: string; session_id: string; time_utc: string; reason: "asked" | "repeated_not_found" | "listed_topic"; conversation: { role: "user" | "assistant"; text: string }[]; pages_consulted: string[] };
export interface HandOffOutlet { readonly name: string; deliver(card: HandOffCard): Promise<void>; }

type OutletConfig = { outlets: string[]; webhookUrl?: string; email?: { send(msg: unknown): Promise<void>; to: string; from: string } };

export function createOutlets(config: OutletConfig, deps: { store: { save(card: HandOffCard): Promise<void> } }): HandOffOutlet[] {
  return config.outlets.map((name): HandOffOutlet => {
    switch (name) {
      case "inbox":
        return { name, deliver: (card) => deps.store.save(card) };
      case "webhook": {
        const url = config.webhookUrl;
        if (!url) throw new Error("the webhook outlet is switched on but webhookUrl is not set");
        return { name, deliver: async (card) => {
          const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(card) });
          if (!res.ok) throw new Error(`the webhook receiver answered HTTP ${res.status}`);
        } };
      }
      case "email": {
        const mail = config.email;
        if (!mail) throw new Error("the email outlet is switched on but the email settings (binding, to, from) are not set");
        return { name, deliver: (card) => mail.send({
          to: mail.to, from: mail.from, subject: `Hand-off (${card.reason}) from a demo visitor`,
          text: [`Reason: ${card.reason}`, `Time: ${card.time_utc}`, `Pages consulted: ${card.pages_consulted.join(", ") || "none"}`, "", ...card.conversation.map((m) => `${m.role}: ${m.text}`)].join("\n"),
        }) };
      }
      default:
        throw new Error(`unknown hand-off outlet "${name}": use inbox, webhook or email`);
    }
  });
}

const FIELDS = ["id", "session_id", "time_utc", "reason", "conversation", "pages_consulted"] as const;
/** Only the listed fields leave the Worker, even if a stored card carries extras (no personal field can leak through here). */
const clean = (c: HandOffCard): HandOffCard => Object.fromEntries(FIELDS.map((k) => [k, c[k]])) as HandOffCard;

/** Three made-up cards, always shown and always labelled, so the screen is never empty. */
const EXAMPLES: HandOffCard[] = [
  { id: "example-1", session_id: "example", time_utc: "2026-12-01T09:14:00Z", reason: "asked", conversation: [{ role: "user", text: "Can I speak to someone about my booking?" }, { role: "assistant", text: "I'll pass this to the support team." }], pages_consulted: ["d13:p1"] },
  { id: "example-2", session_id: "example", time_utc: "2026-12-02T15:40:00Z", reason: "repeated_not_found", conversation: [{ role: "user", text: "Do you service gas boilers?" }, { role: "assistant", text: "That is not in the documents." }, { role: "user", text: "What about gas cookers?" }, { role: "assistant", text: "That is not in the documents. Would you like me to pass this to a person?" }], pages_consulted: ["d01:p1"] },
  { id: "example-3", session_id: "example", time_utc: "2026-12-03T11:05:00Z", reason: "listed_topic", conversation: [{ role: "user", text: "The technician marked my wall while working." }, { role: "assistant", text: "Damage to property is handled by a person. I'll pass this to the support team." }], pages_consulted: ["d12:p1"] },
];

/** A visitor sees only their own cards, plus the three labelled examples. */
export function inboxFor(all: HandOffCard[], sessionId: string): { own: HandOffCard[]; examples: { label: "Example"; card: HandOffCard }[] } {
  return { own: all.filter((c) => c.session_id === sessionId).map(clean), examples: EXAMPLES.map((card) => ({ label: "Example" as const, card: clean(card) })) };
}
