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
    // Claude Sonnet alone (Hari, 2026-12-30, to "Move sample 1's demo to Claude Sonnet only, with these limits?": "Yes, move it"): 5 a visitor, 40 for everyone, no backup model.
    expect(prod.vars).toMatchObject({ CHAT_PROVIDER: "anthropic", CHAT_MODEL: "claude-sonnet-5-6", CHAT_REASONING_EFFORT: "low", VISITOR_DAILY_QUESTIONS: "5", LIVE_DAILY_QUESTIONS: "40" });
    expect(Object.keys(prod.vars).filter((k) => /STANDBY|BASE_URL|KEY/.test(k))).toEqual([]); // no backup, no other address for the calls, and the key is a secret, never a setting
    // The Worker runs in one place where Claude is offered: near a visitor it could run in Hong Kong, where it is not (tried from Singapore, 2026-12-31: every call was taken).
    expect((prod as { placement?: unknown }).placement).toEqual({ region: "aws:ap-southeast-1" });
    // The page names the model and both limits, so they cannot drift apart.
    const page = readFileSync("public/app.js", "utf8");
    expect(page).toContain(`const DEMO_MODEL = "${prod.vars.CHAT_PROVIDER}:${prod.vars.CHAT_MODEL}";`);
    expect(page).toContain(`Each visitor gets ${prod.vars.VISITOR_DAILY_QUESTIONS} live questions a day, and all visitors together get ${prod.vars.LIVE_DAILY_QUESTIONS}.`);
    // The Neuron cap counts the search alone now: room for everyone's 40 questions with two searches each (6 set aside, src/app.ts).
    expect(Number(prod.vars.DEMO_DAILY_NEURON_CAP)).toBeGreaterThanOrEqual(6 * Number(prod.vars.LIVE_DAILY_QUESTIONS));
    // The ceiling each demo has on the shared account. A tighter one (300) shut the box on its release day, over what the free model had used before it (2026-12-31).
    expect(Number(prod.vars.DEMO_DAILY_NEURON_CAP)).toBe(1500);
    // Vars are not inherited by an environment: every cap the local config sets must be restated with the same value (the demo's own is above: the local stand-in model is counted in Neurons).
    for (const k of ["HARNESS_DAILY_NEURON_CAP", "DAILY_CHECK_RESERVE_NEURONS", "ACCOUNT_POOL_NEURONS", "POOL_RESERVE_NEURONS", "OTHER_DEMOS_NEURON_CEILING", "POOL_METER", "VISITOR_DAILY_QUESTIONS", "CHAT_MAX_OUTPUT_TOKENS"]) expect(prod.vars[k], k).toBe(cfg.vars[k]);
  });
  it("the deploy script runs the guard before wrangler and deploys the production environment", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts.deploy).toMatch(/^node scripts\/deploy-guard\.ts && wrangler deploy --env production/);
  });
});
