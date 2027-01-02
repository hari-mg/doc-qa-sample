// The full UI review agreed on 2026-12-24: one group of tests for each of its ten decisions.
// The words and numbers come from the agreed page; how the look is built is in DESIGN.md. Room inside controls has its own file, room.spec.ts.
import { expect, type Locator, type Page } from "@playwright/test";
import { test, THEMES, openAsk, openExamples, openQuestions, tapExample, openPair } from "./helpers.ts";
import { STATES } from "./every-state.ts";

const LAPTOP = { width: 1440, height: 790 }; // the laptop window the design is judged at
const go = (name: string, page: Page) => STATES.find((s) => s.name === name)!.go(page);
const box = async (l: Locator) => (await l.first().boundingBox())!;
type Ink = { left: number; right: number; top: number; bottom: number; rows: number[] };
/** What is drawn in a part of the window: its outer edges, and for each row the share of dots that differ from the ground (the commonest colour). */
async function ink(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<Ink> {
  const png = (await page.screenshot({ clip, scale: "css" })).toString("base64");
  return page.evaluate(async (data) => {
    const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d")!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, n = new Map<string, number>(), at = (i: number) => `${d[i]},${d[i + 1]},${d[i + 2]}`;
    for (let i = 0; i < d.length; i += 4) n.set(at(i), (n.get(at(i)) ?? 0) + 1);
    const ground = [...n].sort((a, b) => b[1] - a[1])[0]![0].split(",").map(Number);
    let left = c.width, right = -1, top = c.height, bottom = -1; const rows = Array.from({ length: c.height }, () => 0);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (Math.abs(d[i]! - ground[0]!) + Math.abs(d[i + 1]! - ground[1]!) + Math.abs(d[i + 2]! - ground[2]!) < 240) continue;
      rows[y]! += 1 / c.width; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return { left, right, top, bottom, rows };
  }, png);
}

test.describe("1. small faults", () => {
  test("phone: a long question shows whole, and the Ask button keeps its size", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    const before = (await box(page.getByTestId("ask-button"))).height;
    const longest = "My dishwasher shows E24 and the water does not drain. ".repeat(6).slice(0, 300);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.getByTestId("question-input").fill(longest);
      if (width === 390) expect((await box(page.getByTestId("ask-button"))).height).toBeCloseTo(before, 0);
      expect(await page.getByTestId("question-input").evaluate((el) => el.scrollHeight - el.clientHeight), `lines cut off at ${width}`).toBeLessThanOrEqual(1);
    }
  });
  test("phone: a long next question does not cover the answer it is asked about", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    for (const [width, height] of [[390, 844], [320, 640]] as const) {
      await page.setViewportSize({ width, height });
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      const q = page.getByTestId("question-input");
      await q.fill("My dishwasher shows E24 and the water does not drain. ".repeat(6).slice(0, 298));
      await q.press("End"); await q.pressSequentially("E2");
      const room = async () => { const b = await box(q), i = await ink(page, { x: b.x + 6, y: Math.ceil(b.y) + 3, width: b.width - 40, height: Math.floor(b.height) - 7 }); return Math.min(i.top + 3, b.height - 4 - i.bottom); }; // whole px: the box can start at a fraction, and its border then spills into the next one
      await expect.poll(room, { message: `room above the first line and below the last at ${width}`, timeout: 3000 }).toBeGreaterThanOrEqual(6); // the box takes a moment to scroll to the end
      expect((await box(page.locator("#composer"))).height, `${width} by ${height}`).toBeLessThanOrEqual(height * 0.36);
    }
  });
  test("the arrow beside 'Try an example' stays at one left edge, open or closed, level with the words", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Not found in the documents");
    const summary = page.locator("details.examples > summary"), seen: Ink[] = [];
    for (const open of [false, true]) {
      if (open) await openExamples(page);
      await summary.scrollIntoViewIfNeeded(); await page.mouse.move(1, 1); await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      const b = await box(summary);
      const arrow = await ink(page, { x: b.x - 4, y: b.y, width: 22, height: b.height }), words = await ink(page, { x: b.x + 22, y: b.y, width: 24, height: b.height });
      seen.push(arrow);
      expect(arrow.right - arrow.left, "an arrow is drawn").toBeGreaterThanOrEqual(5);
      expect(arrow.left - 4, "room between the arrow and the focus outline's side").toBeGreaterThanOrEqual(3);
      expect(Math.abs((arrow.top + arrow.bottom) / 2 - (words.top + words.bottom) / 2), open ? "open" : "closed").toBeLessThanOrEqual(1.5);
    }
    expect(Math.abs(seen[0]!.left - seen[1]!.left)).toBeLessThanOrEqual(1);
  });
  test("the keyboard focus outline around an example is whole", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard");
    for (const colorScheme of THEMES) {
      await page.emulateMedia({ colorScheme });
      await openAsk(page);
      const one = page.getByTestId("example").first();
      await one.waitFor(); await page.keyboard.press("Tab"); await one.focus(); await page.waitForTimeout(200);
      const b = await box(one), { rows } = await ink(page, { x: b.x + 20, y: b.y - 5, width: b.width - 40, height: b.height + 10 }), half = rows.length / 2;
      const full = rows.flatMap((share, y) => (share > 0.9 ? [y] : []));
      expect(full.filter((y) => y < half).length, `top edge, ${colorScheme}`).toBeGreaterThanOrEqual(3);
      expect(full.filter((y) => y > half).length, `bottom edge, ${colorScheme}`).toBeGreaterThanOrEqual(3);
      const side = async (x: number) => { const i = await ink(page, { x, y: b.y + 14, width: 10, height: b.height - 28 }); return Math.min(...i.rows) * 10; }; // px of outline on every line of that side
      expect(await side(b.x - 5), `left side, ${colorScheme}`).toBeGreaterThanOrEqual(2);
      expect(await side(b.x + b.width - 5), `right side, ${colorScheme}`).toBeGreaterThanOrEqual(2);
    }
  });
  test("the gap above 'Try an example' is the same after an answer, a miss, a hand-off, an error and while searching", async ({ page }) => {
    const gaps: Record<string, number> = {};
    for (const name of ["working", "answer", "not-found", "hand-off", "error"]) {
      await go(name, page);
      gaps[name] = await page.evaluate(() => {
        const s = document.querySelector("details.examples > summary")!.getBoundingClientRect().top;
        return Math.round(s - Math.max(...[...document.querySelectorAll(".conversation *")].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.bottom)));
      });
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
    const all = Object.values(gaps);
    expect(Math.min(...all), JSON.stringify(gaps)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...all) - Math.min(...all), JSON.stringify(gaps)).toBeLessThanOrEqual(3);
  });
  test("a page that does not exist: one way back, in the head of the page", async ({ page }) => {
    await go("page-missing", page);
    await expect(page.getByTestId("page-view").locator("button:visible, a:visible")).toHaveCount(1);
  });
  test("phone: links to cited pages are at least 44 px high", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.goto("/report"); await openQuestions(page);
    await expect(page.locator(".cited a").first()).toBeVisible();
    expect(Math.min(...await page.locator(".cited a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(43.5);
  });
  test("a status label's icon grows with larger text", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const w = () => page.getByTestId("answer-status").locator("svg").evaluate((e) => e.getBoundingClientRect().width);
    const before = await w();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect((await w()) / before).toBeCloseTo(2, 1);
  });
});

test.describe("2. one header row on every laptop", () => {
  test("the five screens sit beside the name from 960 px, with room between", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const width of [960, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/");
      const brand = await box(page.locator(".topbar-title")), items = await Promise.all((await page.getByTestId("nav-item").all()).map((i) => box(i)));
      expect(items).toHaveLength(5);
      for (const i of items) expect(i.y < brand.y + brand.height && i.y + i.height > brand.y, `one row at ${width}`).toBe(true);
      expect(Math.min(...items.map((i) => i.x)) - (brand.x + brand.width), `room beside the name at ${width}`).toBeGreaterThanOrEqual(24);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
  test("with larger text the screens wrap beside the name, never over it", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const [width, size] of [[960, "112.5%"], [960, "125%"], [1024, "150%"], [1440, "200%"]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.evaluate((v) => { document.documentElement.style.fontSize = v; }, size);
      const brand = await box(page.locator(".topbar-title"));
      for (const i of await page.getByTestId("nav-item").all()) { const b = await box(i); expect(b.x < brand.x + brand.width && b.y < brand.y + brand.height, `over the name at ${width}, ${size}`).toBe(false); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
  test("just below 960 px the screens are behind the Menu button", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize({ width: 959, height: 720 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /menu/i })).toBeVisible();
  });
});

test.describe("3. 'Ask this live' in sight", () => {
  test("laptop: it stands in the question's row, in sight whatever the answer's length", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const size of [LAPTOP, { width: 1366, height: 768 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      for (const nth of [0, 1]) {
        await openAsk(page);
        await tapExample(page, "Answered with a source", nth);
        const live = await box(page.getByRole("button", { name: /ask this live/i })), bar = await box(page.locator("#composer")), words = await box(page.locator(".answer-text"));
        expect(live.y, `${size.width} by ${size.height}`).toBeGreaterThanOrEqual(0);
        expect(live.y + live.height).toBeLessThanOrEqual(words.y);
        expect(words.y).toBeLessThan(bar.y);
      }
      // The first example covers both versions of the warranty, nine quotes: its whole answer is in sight too.
      await openAsk(page);
      await tapExample(page, "Answered with a source");
      const all = await box(page.locator(".answer-text")), under = await box(page.locator("#composer"));
      expect(all.y + all.height, "the whole answer is in sight").toBeLessThanOrEqual(under.y - 16);
    }
  });
  test("its note never breaks into three lines, at any laptop width", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    for (const width of [960, 1000, 1024, 1100, 1200, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect((await box(page.getByTestId("saved-note"))).height, `at ${width}`).toBeLessThanOrEqual(48);
    }
  });
  test("phone: it stays last, after the sources and Talk to a person", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await openAsk(page);
    const gap = async () => { const note = await box(page.getByTestId("saved-note")), live = await box(page.getByRole("button", { name: /ask this live/i })); return live.y - note.y - note.height; };
    await tapExample(page, "Not found in the documents");
    expect(await gap(), "room between the note and its button").toBeGreaterThanOrEqual(8);
    await tapExample(page, "Answered with a source");
    expect(await gap()).toBeGreaterThanOrEqual(8);
    await expect(page.locator(".source .qline.cells").first()).toBeVisible(); // a table's rows are laid out once the page's text is here
    const [live, aside, list] = [await box(page.locator(".saved-line")), await box(page.locator(".handoff-aside")), await box(page.locator(".sources"))];
    expect(live.y).toBeGreaterThanOrEqual(aside.y + aside.height - 1);
    expect(aside.y).toBeGreaterThanOrEqual(list.y + list.height - 1);
    expect((await box(page.getByTestId("saved-note"))).height, "the note is squeezed beside its button").toBeLessThanOrEqual(48);
  });
});

test("4. small laptop, 1024 by 768: sources beside the answer, five of the nine quotes in sight and the last one a short scroll away", async ({ page, isMobile }) => {
  test.skip(isMobile, "laptop layout");
  await page.setViewportSize({ width: 1024, height: 768 });
  await openAsk(page);
  await tapExample(page, "Answered with a source");
  const text = await box(page.locator(".answer-text")), list = await box(page.locator(".sources")), bar = await box(page.locator("#composer"));
  expect(list.x).toBeGreaterThanOrEqual(text.x + text.width);
  await expect(page.getByTestId("source")).toHaveCount(9);
  // Changed 2026-12-31: the example now covers both versions of the warranty, from three documents, longer than this window. Five quotes show at once, and a short scroll brings the last one clear of the bar.
  const ends = async () => Promise.all((await page.getByTestId("source").all()).map(async (s) => { const b = await box(s); return b.y + b.height; }));
  expect((await ends()).filter((y) => y <= bar.y).length, "quotes in sight at once").toBeGreaterThanOrEqual(5);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  for (const y of await ends()) expect(y).toBeLessThanOrEqual(bar.y);
});

test("5. the question stays in view while the demo searches, and does not move when the answer comes", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((r) => { answer = r; });
  await page.route("**/api/ask", async (r) => { await held; await r.fulfill({ json: { request_id: "r", status: "not_in_documents", parts: [], model: "m", usage: { inputTokens: 1, outputTokens: 1 }, neurons: 1, latency_ms: 5 } }); });
  await openAsk(page);
  await page.getByTestId("question-input").fill("Do you repair garden sheds?");
  await page.getByTestId("ask-button").click();
  await expect(page.getByTestId("step-text")).toBeVisible();
  const asked = page.locator(".asked");
  expect(await page.locator(".asked-row").evaluate((el) => !!el.closest("[aria-live]:not([aria-live=off]), [role=log]")), "not read out a second time").toBe(false);
  await page.waitForTimeout(1800); await expect(page.getByTestId("step-text"), "no step is told from a clock: nothing has happened yet").not.toContainText(/writing/i);
  await expect(asked).toHaveCount(1);
  await expect(asked).toContainText("Do you repair garden sheds?");
  await page.evaluate(() => scrollTo(0, 0));
  const y = (await box(asked)).y;
  answer();
  await expect(page.getByTestId("not-in-docs")).toBeVisible();
  await page.evaluate(() => scrollTo(0, 0));
  expect(Math.abs((await box(asked)).y - y)).toBeLessThanOrEqual(8);
});

test("6. two misses in a row: one message, one offer, one button", async ({ page }) => {
  await go("two-misses", page);
  const answer = page.getByTestId("answer").last();
  await expect(answer).toContainText("That is two questions in a row without an answer. Would you like me to pass this one to a person?");
  await expect(answer.getByRole("button")).toHaveText(["Yes, pass it to a person"]);
  await expect(answer.locator(".message, .notice")).toHaveCount(1);
  // Accepting it hands the question over: states.spec.ts, against the real server.
});

test("7. documents: each line under a title adds something", async ({ page }) => {
  await page.goto("/documents");
  const row = (title: string) => page.getByTestId("doc-row").filter({ hasText: title });
  await expect(row("Warranty policy, version 3 (2026)")).toContainText("Current");
  await expect(row("Warranty policy, version 2 (2025)")).toContainText("Newer: version 3 (2026)");
  await expect(row("Warranty policy, version 2 (2025)")).not.toContainText("Replaced by");
  await expect(row("Price list 2026")).toContainText("Current");
});

test("8. staff inbox: the visitor and the assistant look different, at reading width", async ({ page }) => {
  for (const colorScheme of THEMES) {
    await page.emulateMedia({ colorScheme });
    await go("inbox-open", page);
    const look = (id: string) => page.getByTestId(id).first().evaluate((el) => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return { ground: c.backgroundColor, width: r.width }; });
    const visitor = await look("card-visitor"), assistant = await look("card-assistant");
    expect(visitor.ground).not.toBe(assistant.ground);
    expect(Math.max(visitor.width, assistant.width)).toBeLessThanOrEqual(42 * 16 + 1);
  }
});

test.describe("9. Test report: the result next to its figure", () => {
  test("laptop: the result starts within 160 px of its figure's start, level with it", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    for (const [open, results] of [[() => page.goto("/report"), 3], [() => openPair(page), 6]] as const) { // the newest run on its own, and two runs side by side
    await open();
    await expect(page.getByTestId("mark-row").first()).toBeVisible();
    for (const width of [1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 790 });
    const m = await page.getByTestId("marks-table").evaluate((table) => [...table.querySelectorAll(".score")].filter((s) => s.querySelector(".pill")).map((s) => { const r = document.createRange(); const text = document.createTreeWalker(s, NodeFilter.SHOW_TEXT).nextNode()!; r.selectNodeContents(text); const f = r.getBoundingClientRect(), p = s.querySelector(".pill")!.getBoundingClientRect(); return { gap: Math.round(p.left - f.left), off: Math.abs((r.getClientRects()[0]!.top + r.getClientRects()[0]!.bottom - p.top - p.bottom) / 2) }; }));
    expect(m.length).toBeGreaterThanOrEqual(results);
    for (const x of m) { expect(x.gap).toBeLessThanOrEqual(160); expect(x.off).toBeLessThanOrEqual(1.5); }
    expect(new Set(m.map((x) => x.gap)).size, `every result starts in one column at ${width}`).toBe(1);
    }
    }
  });
  test("laptop: the question bar ends where the sources end", async ({ page, isMobile }) => {
    test.skip(isMobile, "laptop layout");
    await page.setViewportSize({ width: 959, height: 700 });
    await openAsk(page);
    await tapExample(page, "Answered with a source");
    const ask = await box(page.getByTestId("ask-button")), list = await box(page.locator(".sources"));
    expect(Math.abs(ask.x + ask.width - list.x - list.width)).toBeLessThanOrEqual(2);
  });
  test("tablet, 768 px: a table with both models in one row; a narrow phone keeps the list", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    const tops = () => page.getByTestId("mark-row").first().evaluate((row) => [...row.querySelectorAll("td")].map((c) => Math.round(c.getBoundingClientRect().top)));
    await page.setViewportSize({ width: 768, height: 1024 });
    await openPair(page);
    await expect(page.getByTestId("mark-row").first()).toBeVisible();
    expect(new Set(await tops()).size, "one row").toBe(1);
    await expect(page.getByTestId("marks-table").locator("thead")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(new Set(await tops()).size, "a list on a phone").toBeGreaterThan(1);
  });
});

test("10. phone held sideways: the source page's head is one line", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.setViewportSize({ width: 844, height: 390 });
  await go("page", page);
  const [back, title, head] = [await box(page.getByTestId("page-back")), await box(page.locator(".pv-title")), await box(page.locator(".pv-head"))];
  expect(title.x, "the title sits between the buttons").toBeGreaterThanOrEqual(back.x + back.width);
  expect(head.height).toBeLessThanOrEqual(68);
});
