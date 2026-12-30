import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCRIPT_HASH, SECURITY_HEADERS } from "../../src/headers.ts";

// Review finding 21. The browser side (a page with the policy on, no error in its console, a PDF that opens) is in e2e/review-2026-12-30.spec.ts.
describe("security headers", () => {
  const html = readFileSync("public/index.html", "utf8");
  it("the policy names the hash of the one inline script, and the page has no other inline script, style or handler", () => {
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
    expect(inline).toHaveLength(1);
    expect(SCRIPT_HASH, "index.html's script changed: put this hash in src/headers.ts and public/_headers").toBe(`sha256-${createHash("sha256").update(inline[0]![1]!).digest("base64")}`);
    expect(html).not.toMatch(/<style|\sstyle=|\son[a-z]+=/i);
  });
  it("public/_headers gives every static file the same set", () => {
    const block = readFileSync("public/_headers", "utf8").split(/^\/\*\n/m)[1]!.split("\n\n")[0]!;
    const own = Object.fromEntries(block.split("\n").map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
    expect(own).toEqual(SECURITY_HEADERS);
  });
  it("allows nothing from another site, no plug-in and no frame around the page", () => {
    const csp = SECURITY_HEADERS["content-security-policy"]!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/https?:|\*|unsafe/);
  });
});

describe("what the page itself carries", () => {
  const html = readFileSync("public/index.html", "utf8"), js = readFileSync("public/app.js", "utf8");
  it("shares with a title, a sentence and a picture at full addresses (finding 8)", () => {
    for (const p of ["og:title", "og:description", "og:image", "og:url", "og:image:alt"]) expect(html, p).toMatch(new RegExp(`<meta property="${p}" content="[^"]+">`));
    expect(html).toMatch(/og:image" content="https:\/\/[^"]+\/share\.png"/);
    const png = readFileSync("public/share.png");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
  it("lets a phone's text size through (finding 9): the meta is there and Android gets no text-size-adjust", () => {
    expect(html).toContain('<meta name="text-scale" content="scale">');
    const css = readFileSync("public/app.css", "utf8");
    expect(css.replace(/@supports \(-webkit-touch-callout: none\) \{[^}]*\}\s*\}/, "")).not.toContain("text-size-adjust:");
  });
  it("the first view says what app.js then shows, because app.js takes the words from it", () => {
    for (const from of ['heading: $(".first-ask h1").textContent', 'help: $(".first-ask .help").textContent', 'question: $("#first-q").placeholder', "ask: PAGE.help", "text: PAGE.heading"]) expect(js).toContain(from);
  });
});
