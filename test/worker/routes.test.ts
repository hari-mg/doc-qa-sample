import { describe, expect, it } from "vitest";
import { call, makeDeps } from "./helpers.ts";

// Audit of batch 3: the app's HTML must come back for every page route (a reload or an outside link), and a missing file must be a 404, not the app's HTML with a 200.
const shell = "<!doctype html><title>SHELL</title>";
const assets = { fetch: async (input: Request | string) => {
  const p = new URL(typeof input === "string" ? input : input.url).pathname;
  return p === "/" ? new Response(shell, { headers: { "content-type": "text/html" } }) : p === "/docs/real.pdf" ? new Response("%PDF", { headers: { "content-type": "application/pdf" } }) : new Response("Not found", { status: 404 });
} } as unknown as Fetcher;

describe("page routes and missing files", () => {
  it.each(["/documents", "/documents/3/2", "/report", "/report/20261213-1633-dev", "/inbox", "/how-it-works", "/inbox/"])("%s serves the app", async (path) => {
    const res = await call(await makeDeps(), "GET", path, { env: { ASSETS: assets } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("SHELL");
  });
  it.each(["/case-study", "/case-study/", "/case-study?from=old"])("the retired address %s forwards to the case study on the site (decision 6, 2026-12-22)", async (path) => {
    const res = await call(await makeDeps(), "GET", path, { env: { ASSETS: assets } });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://hariharanmohan.com/samples/doc-qa/");
  });
  it("an unknown page serves the app with a 404, so the screen can say 'not found'", async () => {
    const res = await call(await makeDeps(), "GET", "/no/such/page", { env: { ASSETS: assets } });
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("SHELL");
  });
  it.each([["/documents/99/1", 404], ["/documents/3/99", 404], ["/documents/3/0", 404], ["/report/zzz", 404], ["/documents/3/2", 200], ["/report/run-1", 200]])("E7: a page or a run that does not exist is not found, and one that does is: %s, %s", async (path, status) => {
    const files = { fetch: async (input: Request | string) => { const p = new URL(typeof input === "string" ? input : input.url).pathname; return p === "/docs/manifest.json" ? Response.json([{ id: 3, title: "Three", pages: 4 }]) : p === "/results/index.json" ? Response.json([{ id: "run-1" }]) : assets.fetch(input); } } as unknown as Fetcher;
    const res = await call(await makeDeps(), "GET", path, { env: { ASSETS: files } });
    expect(res.status).toBe(status);
    expect(await res.text()).toContain("SHELL");
  });
  it.each(["/docs/nope.pdf", "/missing.js", "/shots/nope.png", "/results/nope.json", "/favicon.ico"])("a missing file %s is a plain 404, not the app", async (path) => {
    const res = await call(await makeDeps(), "GET", path, { env: { ASSETS: assets } });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("SHELL");
  });
  it("a real file is passed through", async () => {
    const res = await call(await makeDeps(), "GET", "/docs/real.pdf", { env: { ASSETS: assets } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
  });
});
