// Bindings that exist only in tests (vitest.config.ts).
declare namespace Cloudflare {
  interface Env { TEST_MIGRATIONS: import("cloudflare:test").D1Migration[]; HARNESS_KEY: string; VISITOR_SECRET: string }
}
