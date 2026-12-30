import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { fillPage, webManifest } from "../../scripts/page.ts";

const html = readFileSync("public/index.html", "utf8"), docs = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as { pages: number }[];
const size = (file: string) => { const png = readFileSync(`public/${file}`); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };

describe("the company's name and the counts come from settings (choice 8)", () => {
  it("the page as it is matches config/company.json and the loaded documents", () => {
    expect(fillPage(html, company, docs)).toBe(html);
    expect(readFileSync("public/site.webmanifest", "utf8")).toBe(webManifest(company));
  });
  it("another company's page names only that company, with its own counts", () => {
    const other = fillPage(html, { ...company, name: "Fern & Co", wordmark: ["Fern", ""], made_up: false, detail_hint: "such as the flat or the month", heading: "Ask about our \"rentals\"", first_question: "When is rent due?", source_of_answers: "Fern & Co", address: "https://help.fern.example" }, [{ pages: 1 }]);
    const visible = other.replace(/<!--[\s\S]*?-->/g, "");
    expect(visible).not.toMatch(/Brightnook|14 documents|hariharanmohan\.com\/share|not a real company/i);
    expect(other).toContain('data-documents="1" data-made-up="false" data-hint="such as the flat or the month"');
    expect(other).toMatch(/<aside class="sample-banner"[^>]* hidden>/);
    expect(html).not.toMatch(/<aside class="sample-banner"[^>]* hidden>/);
    expect(other).toContain("Answers come from the 1 document (1 page) of Fern &amp; Co. Every answer shows its source page.");
    expect(other).toContain('content="Fern"');
    expect(other).toContain('placeholder="When is rent due?"');
    expect(fillPage(other, company, docs)).toBe(html); // and back again
  });
  it("app.js carries no company name and no document count of its own", () => {
    const js = readFileSync("public/app.js", "utf8").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "");
    expect(js).not.toMatch(/Brightnook|\b14 documents\b|\b60 pages\b|the appliance or the model/);
  });
});

describe("the tab and home-screen icons (choice 1, finding 7)", () => {
  it("a picture for tabs, one for iPhones and two for Android, each at its size, with the name Brightnook", () => {
    expect(html).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml">');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Brightnook">');
    expect([size("icon-96.png"), size("apple-touch-icon.png"), size("icon-192.png"), size("icon-512.png")]).toEqual([[96, 96], [180, 180], [192, 192], [512, 512]]);
    expect(JSON.parse(webManifest(company))).toMatchObject({ short_name: "Brightnook", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] });
  });
});
