import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { accountPinned, stripJsoncComments } from "../../scripts/deploy-guard.ts";

// SPEC decision (a): the new account's ID is pinned so nothing deploys to Agam's account. Until it is, deploying must refuse.
describe("deploy guard", () => {
  it("refuses when account_id is missing", () => expect(accountPinned('{ "name": "x" }').ok).toBe(false));
  it("ignores an account_id that is only in a comment", () => expect(accountPinned('// "account_id": "0123456789abcdef0123456789abcdef"\n{ "name": "x" }').ok).toBe(false));
  it("ignores an account_id inside a block comment or after a trailing comment", () => {
    expect(accountPinned('{ /* "account_id": "0123456789abcdef0123456789abcdef" */ "name": "x" }').ok).toBe(false);
    expect(accountPinned('{ "name": "x" // "account_id": "0123456789abcdef0123456789abcdef"\n}').ok).toBe(false);
  });
  it("still finds a real account_id next to comments and URLs in strings", () => {
    expect(accountPinned('{ "url": "https://a.example/x", /* c */ "account_id": "0123456789abcdef0123456789abcdef" // pinned\n}').ok).toBe(true);
  });
  it("refuses a value that is not a 32-character hex ID", () => expect(accountPinned('{ "account_id": "REPLACE_ME" }').ok).toBe(false));
  it("accepts a pinned ID", () => expect(accountPinned('{ "account_id": "0123456789abcdef0123456789abcdef" }').ok).toBe(true));
  it("the real wrangler.jsonc pins Hari's account ID, read with `wrangler whoami` on 2026-12-16 (one account, name \"Hari\")", () => {
    expect(accountPinned(readFileSync("wrangler.jsonc", "utf8")).ok).toBe(true);
  });
  it("the config has no cron trigger (SPEC 10.1: no cron), and the top level has no route (local only)", () => {
    const text = stripJsoncComments(readFileSync("wrangler.jsonc", "utf8"));
    // Only the demo's own settings: a client's copy has another address, and the README tells it to add a daily timer (independent review of 2026-12-30, finding 11).
    const demos = JSON.stringify(JSON.parse(text).env?.production?.routes ?? []).includes("doc-qa.hariharanmohan.com");
    if (demos) expect(text).not.toMatch(/"triggers"|"crons"/);
    expect(JSON.parse(text).routes).toBeUndefined();
  });
  it("production serves only at doc-qa.hariharanmohan.com (agreed 2026-12-13): one custom-domain route, no workers.dev address, no preview URLs", () => {
    const prod = JSON.parse(stripJsoncComments(readFileSync("wrangler.jsonc", "utf8"))).env.production;
    expect(prod.routes).toEqual([{ pattern: "doc-qa.hariharanmohan.com", custom_domain: true }]);
    expect(prod.workers_dev).toBe(false);
    expect(prod.preview_urls).toBe(false);
  });
  it("the live bindings (Workers AI, Vectorize, the real D1 id) sit only in the `production` environment, so local runs and the e2e server stay on the fake adapters (they reach Cloudflare even in `wrangler dev`)", () => {
    const cfg = JSON.parse(stripJsoncComments(readFileSync("wrangler.jsonc", "utf8")));
    expect(Object.keys(cfg.env ?? {})).toEqual(["production"]); // one deploy target, no staging (SPEC 10.1: staging is local)
    expect(cfg.ai).toBeUndefined();
    expect(cfg.vectorize).toBeUndefined();
    expect(cfg.d1_databases[0].database_id).toBe("00000000-0000-0000-0000-000000000000");
    const prod = cfg.env.production;
    expect(prod.name).toBe("doc-qa");
    expect(prod.ai).toEqual({ binding: "AI", remote: true });
    expect(prod.vectorize).toEqual([{ binding: "VECTORIZE", index_name: "doc-qa-chunks", remote: true }]);
    expect(prod.d1_databases).toEqual([{ binding: "DB", database_name: "doc-qa", database_id: "22bb8f78-8951-4069-bcfa-2c4b42b61583", migrations_dir: "migrations", remote: true }]); // `remote: true` is read only by `wrangler dev` (local worker, real database); a deploy ignores it
    // The vectors in the index are bge-m3's 1024 numbers, so the deployed embedder must be the real one (the fake makes 256).
    expect(prod.vars.EMBED_PROVIDER).toBe("workers-ai");
    expect(prod.vars.RERANK_PROVIDER).toBe("workers-ai");
    // The demo model (Hari, 2026-12-17: "Yes, deploy now with gemma-4"; dev set 36 of 40, 21.5 Neurons a question, median 2.9 s, so it meets the cost and latency marks); the standby is the next cheapest, glm-4.7-flash. The published results come from the working model (D-63), not from these.
    expect(prod.vars.CHAT_PROVIDER).toBe("workers-ai");
    expect(prod.vars.CHAT_MODEL).toBe("@cf/google/gemma-4-26b-a4b-it");
    expect(prod.vars.CHAT_STANDBY_MODEL).toBe("@cf/zai-org/glm-4.7-flash");
    // Both models must have a price in config/prices.json, or the caps cannot count their calls.
    const prices = JSON.parse(readFileSync("config/prices.json", "utf8"));
    for (const m of [prod.vars.CHAT_MODEL, prod.vars.CHAT_STANDBY_MODEL]) expect(prices.chat[m], m).toBeDefined();
    // Vars are not inherited by an environment: every cap the local config sets must be restated with the same value.
    for (const k of ["DEMO_DAILY_NEURON_CAP", "HARNESS_DAILY_NEURON_CAP", "DAILY_CHECK_RESERVE_NEURONS", "ACCOUNT_POOL_NEURONS", "POOL_RESERVE_NEURONS", "OTHER_DEMOS_NEURON_CEILING", "POOL_METER", "VISITOR_DAILY_QUESTIONS", "CHAT_MAX_OUTPUT_TOKENS"]) expect(prod.vars[k], k).toBe(cfg.vars[k]);
  });
  it("the deploy script runs the guard before wrangler and deploys the production environment", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts.deploy).toMatch(/^node scripts\/deploy-guard\.ts && wrangler deploy --env production/);
  });
});
