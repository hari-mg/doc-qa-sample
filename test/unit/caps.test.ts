import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BadOutput, ModelGone, QuotaExceeded, Timeout } from "../../src/errors.ts";
import { addressOf, chatNeurons, dayUtc, estimateNeurons, failedCallNeurons, harnessGate, poolConfigFromEnv, poolRemaining, nextReset, searchNeurons, visitorKey, type PoolConfig, type PoolUse, type Prices } from "../../src/caps.ts";
import { stripJsoncComments } from "../../scripts/deploy-guard.ts";

const prices = JSON.parse(readFileSync("config/prices.json", "utf8")) as Prices & { source_url: string; date_read: string };

describe("price table (SPEC section 8: a price change is one file)", () => {
  it("carries its source URL and the date it was read", () => {
    expect(prices.source_url).toMatch(/^https:\/\/developers\.cloudflare\.com\//);
    expect(prices.date_read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("lists the three candidate answer models and the local reference", () => {
    expect(Object.keys(prices.chat)).toEqual(expect.arrayContaining(["@cf/ibm-granite/granite-4.0-h-micro", "@cf/zai-org/glm-4.7-flash", "@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-20b"]));
  });
});

describe("chatNeurons: SPEC section 9's arithmetic (2,800 tokens in, 350 out)", () => {
  const usage = { inputTokens: 2800, outputTokens: 350 };
  it.each([
    ["@cf/ibm-granite/granite-4.0-h-micro", 7.9],
    ["@cf/zai-org/glm-4.7-flash", 28.1],
    ["@cf/google/gemma-4-26b-a4b-it", 35.0],
    ["@cf/openai/gpt-oss-20b", 60.5],
  ])("%s costs about %f Neurons for the chat call", (model, expected) => expect(chatNeurons(model, usage, prices)).toBeCloseTo(expected, 0));
  it("throws for a model that is not in the table instead of guessing a price", () => expect(() => chatNeurons("@cf/unknown/model", usage, prices)).toThrow(/price/i));
});

describe("daily reset text (layer K: time left plus 00:00 UTC)", () => {
  it("is the next 00:00 UTC, from any time of the day", () => {
    for (const t of ["2026-12-14T00:00:30Z", "2026-12-14T19:00:00Z", "2026-12-14T23:59:59Z"]) expect(nextReset(new Date(t))).toBe("2026-12-15T00:00:00.000Z");
    expect(nextReset(new Date("2026-12-31T12:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
  it("names the UTC day", () => expect(dayUtc(new Date("2026-12-14T23:59:59Z"))).toBe("2026-12-14"));
});

describe("visitorKey (SPEC section 9: a keyed hash of the address, new each day, the address never stored)", () => {
  it("is stable within a day and changes the next day", async () => {
    const a = await visitorKey("203.0.113.5", "2026-12-14", "secret");
    expect(await visitorKey("203.0.113.5", "2026-12-14", "secret")).toBe(a);
    expect(await visitorKey("203.0.113.5", "2026-12-15", "secret")).not.toBe(a);
  });
  it("differs for another address or another secret, and never contains the address", async () => {
    const a = await visitorKey("203.0.113.5", "2026-12-14", "secret");
    await expect(visitorKey("203.0.113.5", "2026-12-14", "")).rejects.toThrow(/VISITOR_SECRET/); // a missing secret is named, not a Web Crypto error
    await expect(visitorKey("203.0.113.5", "2026-12-14", undefined as unknown as string)).rejects.toThrow(/VISITOR_SECRET/);
    expect(await visitorKey("203.0.113.6", "2026-12-14", "secret")).not.toBe(a);
    expect(await visitorKey("203.0.113.5", "2026-12-14", "other")).not.toBe(a);
    expect(a).not.toContain("203.0.113.5");
    expect(a).toMatch(/^[0-9a-f]{32,}$/);
  });
  // Review finding 4: one home gets a whole IPv6 /64, so the other half can change at will.
  it("counts one IPv6 /64 as one address, and a written-out one as the short one", async () => {
    expect(addressOf("2001:db8:1:2:aaaa::1")).toBe(addressOf("2001:0db8:0001:0002:ffff:1:2:3"));
    expect(addressOf("2001:db8:1:3::1")).not.toBe(addressOf("2001:db8:1:2::1"));
    expect(addressOf("2001:db8::1")).toBe("2001:db8:0:0");
    expect(addressOf("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(addressOf("203.0.113.5")).toBe("203.0.113.5");
  });
});

// SPEC 9 (revised 2026-12-13): one shared pool of 10,000 Neurons a day; live runs draw only on leftovers.
const CFG: PoolConfig = { pool: 10_000, poolReserve: 500, harnessCeiling: 3_000, checkReserve: 150, demoCeiling: 1_500 };
const use = (over: Partial<PoolUse> = {}): PoolUse => ({ ownUsedToday: 0, harnessUsedToday: 0, checkUsedToday: 0, othersUsedToday: 0, ...over });
describe("the shared pool: poolRemaining and harnessGate", () => {
  it("remaining is the pool minus this demo's use minus the other demos' use", () => expect(poolRemaining(CFG, use({ ownUsedToday: 1_000, othersUsedToday: 1_500 }))).toBe(7_500));
  it("remaining never goes below zero", () => expect(poolRemaining(CFG, use({ ownUsedToday: 9_000, othersUsedToday: 3_000 }))).toBe(0));
  it("a run goes ahead while the pool stays above its reserve", () => expect(harnessGate("run", 40, CFG, use({ ownUsedToday: 1_000, othersUsedToday: 1_500 }))).toEqual({ ok: true }));
  it("a run is refused as pool_low when its estimate would take the pool below the reserve", () => {
    const u = use({ ownUsedToday: 1_000, othersUsedToday: 8_400 }); // 600 left
    expect(harnessGate("run", 40, CFG, u)).toEqual({ ok: true });    // 560 left after, above 500
    expect(harnessGate("run", 150, CFG, u)).toEqual({ ok: false, reason: "pool_low" }); // 450 left after
  });
  it("a run is refused at its own ceiling less the daily check's reserve", () => {
    expect(harnessGate("run", 40, CFG, use({ harnessUsedToday: 2_800 }))).toEqual({ ok: true });
    expect(harnessGate("run", 40, CFG, use({ harnessUsedToday: 2_820 }))).toEqual({ ok: false, reason: "harness_ceiling" });
  });
  it("the daily check keeps its own reserve, even when runs are paused and the pool is under its reserve", () => {
    const low = use({ ownUsedToday: 1_000, othersUsedToday: 8_400, harnessUsedToday: 2_900 });
    expect(harnessGate("run", 40, CFG, low).ok).toBe(false);
    expect(harnessGate("daily_check", 40, CFG, { ...low, checkUsedToday: 100 })).toEqual({ ok: true });
    expect(harnessGate("daily_check", 40, CFG, { ...low, checkUsedToday: 120 })).toEqual({ ok: false, reason: "check_reserve" });
  });
  it("even the daily check is refused when the pool cannot pay for it at all", () => expect(harnessGate("daily_check", 40, CFG, use({ othersUsedToday: 9_990 }))).toEqual({ ok: false, reason: "pool_low" }));
});
describe("pool numbers come from config, never from constants (SPEC 9)", () => {
  const env = { ACCOUNT_POOL_NEURONS: "10000", POOL_RESERVE_NEURONS: "500", HARNESS_DAILY_NEURON_CAP: "3000", DAILY_CHECK_RESERVE_NEURONS: "150", DEMO_DAILY_NEURON_CAP: "1500" };
  it("reads all five from environment values", () => expect(poolConfigFromEnv(env)).toEqual(CFG));
  it("a different config gives a different decision, so nothing is hard-coded", () => {
    const small = poolConfigFromEnv({ ...env, ACCOUNT_POOL_NEURONS: "2000", POOL_RESERVE_NEURONS: "1000" });
    expect(small.pool).toBe(2_000);
    expect(harnessGate("run", 40, small, use({ ownUsedToday: 1_000 }))).toEqual({ ok: false, reason: "pool_low" });
  });
  it.each(Object.keys(env))("throws naming %s when it is missing or not a number", (k) => {
    expect(() => poolConfigFromEnv({ ...env, [k]: undefined })).toThrow(new RegExp(k));
    expect(() => poolConfigFromEnv({ ...env, [k]: "lots" })).toThrow(new RegExp(k));
  });
  it("wrangler.jsonc carries every pool number as a var", () => {
    const text = readFileSync("wrangler.jsonc", "utf8");
    for (const k of [...Object.keys(env), "OTHER_DEMOS_NEURON_CEILING", "POOL_METER"]) expect(text, k).toContain(`"${k}"`);
  });
});

// SPEC 9: a failed call is still charged (sample 2's audit: two failed calls charged 0 Neurons and left the pool unseen).
describe("failed calls are charged", () => {
  const M = "@cf/google/gemma-4-26b-a4b-it";
  it("estimateNeurons: prompt characters / 3 as input tokens plus the whole maxOutputTokens", () => {
    expect(estimateNeurons(M, 8400, 600, prices)).toBeCloseTo(chatNeurons(M, { inputTokens: 2800, outputTokens: 600 }, prices), 5);
  });
  it("the estimate is never lower than a normal call of the same prompt that stays under maxOutputTokens", () => {
    expect(estimateNeurons(M, 8400, 600, prices)).toBeGreaterThanOrEqual(chatNeurons(M, { inputTokens: 2800, outputTokens: 350 }, prices));
  });
  it("an empty or unusable reply that reported its usage is charged that usage, not an estimate", () => {
    const err = new BadOutput("empty reply", { inputTokens: 2800, outputTokens: 590 });
    expect(failedCallNeurons(err, M, 8400, 600, prices)).toBeCloseTo(chatNeurons(M, { inputTokens: 2800, outputTokens: 590 }, prices), 5);
  });
  // Changed 2026-12-30 (review finding 29): a network error or a refusal ran nothing, yet each cost about 98 Neurons, and 15 of them paused the demo for the day.
  it("a call that never ran (the provider failed or could not be reached) is not charged", () => {
    for (const err of [new TypeError("fetch failed"), new Error("3040: no capacity"), "odd"]) expect(failedCallNeurons(err, M, 8400, 600, prices)).toBe(0);
  });
  it("a search costs its embedding and its re-ranking at their listed prices; a local model costs nothing", () => {
    const use = { embedder: "workers-ai:@cf/baai/bge-m3", embedChars: 40, reranker: "workers-ai:@cf/baai/bge-reranker-base", rerankChars: 20_000 };
    expect(searchNeurons(use, prices)).toBeCloseTo((10 * 1075 + 5000 * 283) / 1e6, 8);
    expect(searchNeurons({ ...use, embedder: "fake:hash-256", reranker: "passthrough" }, prices)).toBe(0);
  });
  it("a timeout and an unusable reply without usage are charged the estimate", () => {
    const est = estimateNeurons(M, 8400, 600, prices);
    for (const err of [new Timeout("slow"), new BadOutput("not json")]) expect(failedCallNeurons(err, M, 8400, 600, prices), err.name).toBeCloseTo(est, 5);
  });
  it("a refused call (ModelGone, QuotaExceeded) is not charged", () => {
    expect(failedCallNeurons(new ModelGone("410 5028"), M, 8400, 600, prices)).toBe(0);
    expect(failedCallNeurons(new QuotaExceeded("4006"), M, 8400, 600, prices)).toBe(0);
  });
  it("an unknown model still throws instead of charging nothing", () => expect(() => failedCallNeurons(new Timeout("slow"), "@cf/unknown/model", 100, 100, prices)).toThrow(/price/i));
});

// 19 and 22 December 2026: a check run by hand on a day the scheduled one also ran was refused at its last question, and the demo's footer said "not working".
describe("the daily check's own allowance, as deployed", () => {
  it("fits two full checks on one day (22 Neurons a question, as counted live; 64 is the most the estimate before a question can be)", () => {
    const wrangler = JSON.parse(stripJsoncComments(readFileSync("wrangler.jsonc", "utf8"))) as { vars: Record<string, string>; env: { production: { vars: Record<string, string> } } };
    for (const vars of [wrangler.vars, wrangler.env.production.vars]) {
      const cfg = poolConfigFromEnv(vars);
      const refused = [0, 1, 2, 3, 4, 5].filter((asked) => !harnessGate("daily_check", 64, cfg, use({ ownUsedToday: asked * 22, checkUsedToday: asked * 22, othersUsedToday: 1_500 })).ok);
      expect(refused, "questions refused, counting from 0").toEqual([]);
    }
  });
});
