// Typed errors from the model interface (SPEC section 8) plus the marker the build uses for code that is not written yet.
export class ModelGone extends Error { override name = "ModelGone"; } // HTTP 410 or error 5028: Cloudflare switched the model off
export class QuotaExceeded extends Error { override name = "QuotaExceeded"; } // the account's daily Neurons are used up
export type Usage = { inputTokens: number; outputTokens: number };
/** The call ran out of time; Cloudflare may still have run (and billed) it. `usage` is set only when the adapter knows it. */
export class Timeout extends Error { override name = "Timeout"; usage?: Usage; constructor(message: string, usage?: Usage) { super(message); this.usage = usage; } }
/** The model's reply is not the JSON asked for (including an empty reply). `usage` is the reported usage of that reply, when there was one: it was billed. */
export class BadOutput extends Error { override name = "BadOutput"; usage?: Usage; constructor(message: string, usage?: Usage) { super(message); this.usage = usage; } }

/** Waits at most `ms` for the work; after that it fails with Timeout (the work itself is not stopped). */
export function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const clock = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Timeout(`${what} did not answer in ${ms} ms`)), ms); });
  return Promise.race([work, clock]).finally(() => clearTimeout(timer));
}

/** Thrown by every stub. The status script counts failures with this name as "failing for the right reason". */
export class NotBuilt extends Error {
  override name = "NotBuilt";
  constructor(what: string) { super(`NOT BUILT: ${what}`); }
}
export function notBuilt(what: string): never { throw new NotBuilt(what); }
