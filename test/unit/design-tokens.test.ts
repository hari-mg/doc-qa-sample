import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkCss, checkScript, componentContrast, contrast, parseFrontMatter, readDesign } from "../../scripts/design-tokens.ts";

// D-61 / DESIGN.md: the look comes only from DESIGN.md. Colours, fonts, font sizes, corner radii and animation times in the code must be the ones it lists.
const md = readFileSync("DESIGN.md", "utf8");
const css = readFileSync("public/app.css", "utf8");
const js = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");
const design = readDesign(md);

describe("DESIGN.md itself", () => {
  it("has the two themes with the same colour names, and every colour is a hex value or one rgba scrim", () => {
    expect(Object.keys(design.dark).sort()).toEqual(Object.keys(design.light).sort());
    for (const v of [...Object.values(design.light), ...Object.values(design.dark)]) expect(v).toMatch(/^(#[0-9A-F]{6}|rgba\([\d., ]+\))$/);
  });
  it("lists the sections of Google's DESIGN.md format in their order", () => {
    const order = ["Overview", "Colors", "Typography", "Layout", "Elevation & Depth", "Shapes", "Motion", "Voice & Content Strategy", "Components", "Do's and Don'ts"];
    const found = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]!);
    expect(found).toEqual(order);
  });
  it("every component's text on its ground passes WCAG AA 4.5:1 (the DESIGN.md linter's contrast-ratio rule)", () => {
    const rows = componentContrast(design);
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const r of rows) expect(r.ratio, `${r.name} is ${r.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
  });
  it("text pairs named in the colour table keep their ratios, light and dark", () => {
    const pairs: [string, string, "light" | "dark", number][] = [["soot", "paper", "light", 17.12], ["soot", "butter", "light", 15.05], ["graphite", "paper", "light", 7.59], ["brick", "paper", "light", 6.19], ["soot", "paper", "dark", 15.69], ["graphite", "paper", "dark", 8.68], ["brick", "paper", "dark", 8.74]];
    for (const [a, b, theme, want] of pairs) expect(contrast(design[theme][a]!, design[theme][b]!)).toBeCloseTo(want, 1);
    // lamp is a ground, never a text colour: soot in the dark theme would fail on it, which is why on-lamp exists
    expect(contrast(design.dark.soot!, design.dark.lamp!)).toBeLessThan(3);
    expect(contrast(design.dark["on-lamp"]!, design.dark.lamp!)).toBeGreaterThanOrEqual(4.5);
  });
  it("what is seen but is not text on a solid colour passes too: outlines 3:1, and the dark theme's see-through highlight 4.5:1 over its paper", () => {
    for (const t of ["light", "dark"] as const) for (const ground of ["paper", "band"]) expect(contrast(design[t].edge!, design[t][ground]!), `${t} edge on ${ground}`).toBeGreaterThanOrEqual(3);
    const [r, g, b, a] = design.dark.hl!.match(/[\d.]+/g)!.map(Number) as [number, number, number, number], paper = [1, 3, 5].map((i) => parseInt(design.dark.paper!.slice(i, i + 2), 16));
    const mixed = `#${[r, g, b].map((c, i) => Math.round(c * a + paper[i]! * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
    expect(contrast(design.dark["hl-ink"]!, mixed)).toBeCloseTo(7.87, 1);
  });
  it("one text scale (decision 1, 2026-12-22): normal text and quotes 16, the answer 18, the page heading 28 to 40", () => {
    expect(design.sizes).toMatchObject({ body: "1rem", lead: "1.125rem", display: "clamp(1.75rem, 1rem + 2.2vw, 2.5rem)" });
    expect(Object.values(design.sizes).filter((v) => /^[\d.]+rem$/.test(v)).every((v) => parseFloat(v) >= 0.8125 && parseFloat(v) <= 1.625)).toBe(true);
  });
  it("reads the front matter the way the checks assume", () => {
    expect((parseFrontMatter(md).rounded as Record<string, string>).slip).toBe("12px");
    expect(design.durations).toEqual(["150ms", "200ms", "1200ms"]);
  });
});

describe("the code uses only what DESIGN.md lists", () => {
  it("public/app.css: no colour, font, size, radius or animation time outside DESIGN.md", () => expect(checkCss(css, design)).toEqual([]));
  it("public/app.js and index.html: no colour literal, no inline style, no font family", () => expect(checkScript(js, html)).toEqual([]));
});

describe("the check itself catches each kind of departure (a check that cannot fail proves nothing)", () => {
  const good = `:root{--f-head:${design.fonts.head};--f-body:${design.fonts.body};}`;
  const any = (c: string) => checkCss(`${css}\n${c}`, design);
  it("a colour literal in a rule", () => expect(any(".x{color:#123456}").some((m) => m.includes("colour literal"))).toBe(true));
  it("a named colour", () => expect(any(".x{background:white}").some((m) => m.includes("colour literal"))).toBe(true));
  it("rgba in a border", () => expect(any(".x{border:1px solid rgba(0,0,0,.2)}").some((m) => m.includes("colour literal"))).toBe(true));
  it("a changed token value", () => expect(checkCss(css.replace(design.light.lamp!, "#FFD43C"), design).some((m) => m.includes("--c-lamp"))).toBe(true));
  it("a font family that is not a token", () => expect(any(".x{font-family:Arial}").some((m) => m.includes("font family"))).toBe(true));
  it("a pixel font size", () => expect(any(".x{font-size:19px}").some((m) => m.includes("font size"))).toBe(true));
  it("a font shorthand", () => expect(any(".x{font:700 20px sans-serif}").some((m) => m.includes("shorthand"))).toBe(true));
  it("a radius that is not a token", () => expect(any(".x{border-radius:9px}").some((m) => m.includes("radius"))).toBe(true));
  it("a shadow", () => expect(any(".x{box-shadow:0 1px 2px var(--c-soot)}").some((m) => m.includes("shadow"))).toBe(true));
  it("an animation time that is not listed, and motion outside the no-preference query", () => {
    expect(any("@media (prefers-reduced-motion: no-preference){.x{transition:color 300ms}}").some((m) => m.includes("300ms"))).toBe(true);
    expect(any(".x{transition:color 150ms}").some((m) => m.includes("prefers-reduced-motion"))).toBe(true);
  });
  it("a script with a colour literal or an inline style", () => {
    expect(checkScript(`${js}\nel.style.color = "red"; const c = "#abcdef";`, html).length).toBeGreaterThanOrEqual(2);
    expect(checkScript(js, `${html}<p style="color:red">x</p>`)).toContain("index.html sets an inline style");
  });
  it("a colour in DESIGN.md that the CSS never uses", () => expect(checkCss(css.replaceAll("var(--c-line)", "var(--c-soot)"), design).some((m) => m.includes("never uses it"))).toBe(true));
  void good;
});
