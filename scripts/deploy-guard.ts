// `npm run deploy` runs this first. It refuses to continue unless wrangler.jsonc pins an account_id (read with `wrangler whoami`
// at the first deploy, SPEC decision (a) revised 2026-12-13), so a deploy never lands in the wrong account by accident.
import { readFileSync } from "node:fs";

// Removes line and block comments without touching text inside strings.
export function stripJsoncComments(src: string): string {
  let out = "";
  for (let i = 0; i < src.length; ) {
    const c = src[i]!, n = src[i + 1];
    if (c === '"') { let j = i + 1; while (j < src.length && src[j] !== '"') j += src[j] === "\\" ? 2 : 1; out += src.slice(i, j + 1); i = j + 1; }
    else if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; }
    else if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 2; }
    else { out += c; i++; }
  }
  return out;
}

export function accountPinned(jsonc: string): { ok: boolean; reason: string } {
  const stripped = stripJsoncComments(jsonc);
  const m = /"account_id"\s*:\s*"([^"]*)"/.exec(stripped);
  if (!m) return { ok: false, reason: 'wrangler.jsonc has no "account_id". Read the account ID with `wrangler whoami` and pin it at the first deploy (SPEC decision (a), revised 2026-12-13).' };
  if (!/^[0-9a-f]{32}$/.test(m[1]!)) return { ok: false, reason: `account_id "${m[1]}" is not a 32-character hex Cloudflare account ID.` };
  return { ok: true, reason: "account_id is pinned." };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = accountPinned(readFileSync("wrangler.jsonc", "utf8"));
  console.log(r.reason);
  process.exit(r.ok ? 0 : 1);
}
