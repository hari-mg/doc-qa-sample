// Neuron accounting, daily caps and the reset text (SPEC section 9, 3.4, layer K). STUB.
import { ModelGone, QuotaExceeded } from "./errors.ts";
export type Prices = { chat: Record<string, { input: number; output: number }>; embed: Record<string, { input: number }>; rerank: Record<string, { input: number }> };
export function chatNeurons(model: string, usage: { inputTokens: number; outputTokens: number }, prices: Prices): number {
  const p = prices.chat[model];
  if (!p) throw new Error(`no price for model ${model} in config/prices.json`); // never guess a price
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
}
/** Worst-case-ish Neurons for a call whose usage is unknown: prompt characters / 3 as input tokens, plus the whole maxOutputTokens, at the model's price (SPEC 9). */
export function estimateNeurons(model: string, promptChars: number, maxOutputTokens: number, prices: Prices): number {
  return chatNeurons(model, { inputTokens: Math.ceil(promptChars / 3), outputTokens: maxOutputTokens }, prices);
}
/** What a failed call costs the cap: reported usage if the error carries it; the estimate when the usage is unknown (Timeout, network error, BadOutput without usage); 0 for ModelGone and QuotaExceeded, which Cloudflare refused. */
export function failedCallNeurons(err: unknown, model: string, promptChars: number, maxOutputTokens: number, prices: Prices): number {
  if (err instanceof ModelGone || err instanceof QuotaExceeded) return 0;
  const usage = (err as { usage?: { inputTokens: number; outputTokens: number } } | null)?.usage;
  if (usage) return chatNeurons(model, usage, prices);
  return estimateNeurons(model, promptChars, maxOutputTokens, prices);
}
/** Time left to the next 00:00 UTC, rounded up: "5 hours (00:00 UTC)" or "30 min (00:00 UTC)". */
export function resetText(now: Date): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const minutes = Math.max(1, Math.ceil((next - now.getTime()) / 60_000));
  const hours = Math.ceil(minutes / 60);
  return minutes < 60 ? `${minutes} min (00:00 UTC)` : `${hours} ${hours === 1 ? "hour" : "hours"} (00:00 UTC)`;
}
/** A keyed hash of IP and browser, new each day; the IP itself is never stored (SPEC 9). */
export async function visitorKey(ip: string, userAgent: string, day: string, secret: string): Promise<string> {
  if (typeof secret !== "string" || secret === "") throw new Error("VISITOR_SECRET is not set: set it as a Worker secret (local runs: --var VISITOR_SECRET:...).");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${day}\n${ip}\n${userAgent}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function dayUtc(now: Date): string { return now.toISOString().slice(0, 10); }

// The shared Neuron pool (SPEC 9, revised 2026-12-13): every number is config, none is a constant here.
export type PoolConfig = { pool: number; poolReserve: number; harnessCeiling: number; checkReserve: number; demoCeiling: number };
export type PoolUse = { ownUsedToday: number; harnessUsedToday: number; checkUsedToday: number; othersUsedToday: number };
export type Gate = { ok: true } | { ok: false; reason: "pool_low" | "harness_ceiling" | "check_reserve" };
/** Reads ACCOUNT_POOL_NEURONS, POOL_RESERVE_NEURONS, HARNESS_DAILY_NEURON_CAP, DAILY_CHECK_RESERVE_NEURONS, DEMO_DAILY_NEURON_CAP; throws naming a missing or non-numeric one. */
export function poolConfigFromEnv(env: Record<string, unknown>): PoolConfig {
  const num = (name: string): number => {
    const v = Number(env[name]);
    if (env[name] === undefined || env[name] === "" || !Number.isFinite(v) || v < 0) throw new Error(`${name} is missing or not a number (it is config, SPEC 9)`);
    return v;
  };
  return { pool: num("ACCOUNT_POOL_NEURONS"), poolReserve: num("POOL_RESERVE_NEURONS"), harnessCeiling: num("HARNESS_DAILY_NEURON_CAP"), checkReserve: num("DAILY_CHECK_RESERVE_NEURONS"), demoCeiling: num("DEMO_DAILY_NEURON_CAP") };
}
/** Neurons left in the shared pool today: pool minus this demo's use minus the other demos' use. */
export function poolRemaining(cfg: PoolConfig, use: PoolUse): number { return Math.max(0, cfg.pool - use.ownUsedToday - use.othersUsedToday); }
/** Decides, from reads only, whether a harness call may go ahead. A run needs the pool to stay above its reserve and its own ceiling (less the daily check's reserve) to hold; the daily check needs only its own reserve and a pool that can pay for it. */
export function harnessGate(kind: "run" | "daily_check", estimate: number, cfg: PoolConfig, use: PoolUse): Gate {
  const remaining = poolRemaining(cfg, use);
  if (kind === "daily_check") {
    if (use.checkUsedToday + estimate > cfg.checkReserve) return { ok: false, reason: "check_reserve" };
    return remaining >= estimate ? { ok: true } : { ok: false, reason: "pool_low" };
  }
  if (remaining - estimate < cfg.poolReserve) return { ok: false, reason: "pool_low" };
  if (use.harnessUsedToday + estimate > cfg.harnessCeiling - cfg.checkReserve) return { ok: false, reason: "harness_ceiling" };
  return { ok: true };
}
/** How much the other demos on the account have used today (the declared meter counts them at their full ceiling). */
/** `ownUsedToday` is this demo's own use (its counters), which the analytics meter subtracts from the account total; the declared meter ignores it. */
export interface PoolMeter { othersUsedToday(day: string, ownUsedToday: number): Promise<number>; }
