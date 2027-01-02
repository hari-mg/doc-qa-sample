// Hand-off outlets: the demo inbox is the only one switched on in the demo; email and webhook are built and tested with fakes.
import type { HandOffReason } from "./types.ts";

/** Why a card was made: the visitor's or the model's reason, two misses in a row, or a listed topic with no closer reason. */
export type CardReason = Exclude<HandOffReason, "other" | "flood" | "hazard" | "swallowed" | "breaker"> | "repeated_not_found" | "listed_topic";
/** What the visitor reads, one line for each reason (review finding 14). The server's words, so the screen, the inbox and the email say the same. */
export const HANDOFF_LINES: Record<CardReason, string> = {
  asked: "I've passed this to the support team.",
  repeated_not_found: "I've passed this to the support team.",
  listed_topic: "I've passed this to the support team.",
  complaint: "I'm sorry about that. A person handles complaints and damage, so I've passed this to the support team.",
  booking: "The support team changes and cancels bookings, so I've passed this to them.",
  refund: "A person decides on refunds, so I've passed this to the support team.",
  danger: "I've passed this to the support team, marked urgent.",
};
const SUBJECTS: Record<CardReason, string> = {
  asked: "Hand-off: asked for a person", repeated_not_found: "Hand-off: two questions without an answer", listed_topic: "Hand-off: a topic that needs a person",
  complaint: "Hand-off: a complaint or damage", booking: "Hand-off: a booking or an account", refund: "Hand-off: a refund", danger: "URGENT hand-off: danger reported",
};
export type HandOffCard = { id: string; session_id: string; time_utc: string; reason: CardReason; conversation: { role: "user" | "assistant"; text: string }[]; pages_consulted: string[] };
export interface HandOffOutlet { readonly name: string; deliver(card: HandOffCard): Promise<void>; }

type OutletConfig = { outlets: string[]; webhookUrl?: string; email?: { send(msg: unknown): Promise<void>; to: string; from: string } };

/** A line break in a question is indented, so its next line cannot pass for a line of the assistant's. */
const indented = (t: string) => t.replace(/[\r\n\v\f\u0085\u2028\u2029]+/g, "\n    ");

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
          to: mail.to, from: mail.from, subject: SUBJECTS[card.reason],
          text: [`Time: ${card.time_utc}`, `Pages consulted: ${card.pages_consulted.map((p) => p.replace(/^d0*(\d+):p(\d+)$/, "document $1, page $2")).join("; ") || "none"}`, "", ...card.conversation.map((m) => `${m.role === "user" ? "Visitor" : "Assistant"}: ${indented(m.text)}`)].join("\n"),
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
  { id: "example-1", session_id: "example", time_utc: "2026-12-01T09:14:00Z", reason: "asked", conversation: [{ role: "user", text: "Can I speak to someone about my booking?" }, { role: "assistant", text: "I've passed this to the support team." }], pages_consulted: ["d6:p1"] },
  { id: "example-2", session_id: "example", time_utc: "2026-12-02T15:40:00Z", reason: "repeated_not_found", conversation: [{ role: "user", text: "Can you repair my robot vacuum?" }, { role: "assistant", text: "I couldn't find this in the documents." }, { role: "user", text: "Do you sell second-hand washing machines?" }, { role: "assistant", text: "I couldn't find this in the documents. Would you like me to pass this to a person?" }], pages_consulted: ["d01:p1"] },
  { id: "example-3", session_id: "example", time_utc: "2026-12-03T11:05:00Z", reason: "complaint", conversation: [{ role: "user", text: "The technician marked my wall while working." }, { role: "assistant", text: HANDOFF_LINES.complaint }], pages_consulted: ["d12:p1"] },
];

/** A visitor sees only their own cards, plus the three labelled examples. */
export function inboxFor(all: HandOffCard[], sessionId: string): { own: HandOffCard[]; examples: { label: "Example"; card: HandOffCard }[] } {
  return { own: all.filter((c) => c.session_id === sessionId).map(clean), examples: EXAMPLES.map((card) => ({ label: "Example" as const, card: clean(card) })) };
}
