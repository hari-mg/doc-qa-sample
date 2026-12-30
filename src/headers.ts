// The browser's own protections, on every response (review finding 21). The files the asset store serves without the Worker get the same set from
// public/_headers; test/unit/headers.test.ts keeps the two, and the hash of the one inline script in index.html, in step.
export const SCRIPT_HASH = "sha256-UTGpaa46Q2uBG0PhcNW2hTaWhwq5YLWxorlo9+niXSw=";
export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": `default-src 'self'; script-src 'self' '${SCRIPT_HASH}'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "strict-transport-security": "max-age=31536000",
};
/** "no-transform": without it Cloudflare may add a script of its own to the page, which the policy above would then block. */
export const PAGE_CACHE = "public, max-age=0, must-revalidate, no-transform";

export function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}
