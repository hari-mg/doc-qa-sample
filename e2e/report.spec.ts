import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { openQuestions, test, useStandInRun } from "./helpers.ts";

test.describe("Test report", () => {
  test("test report shows the marks and the per-question table", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("marks-table")).toBeVisible();
    await expect(page.getByTestId("mark-row")).toHaveCount(3);
    await expect(page.getByTestId("run-meta")).toContainText(/model/i);
    await expect(page.getByTestId("run-meta")).toContainText(/dataset/i);
    await openQuestions(page);
  });
  test("the failed-only filter shows only failed questions", async ({ page }) => {
    await page.goto("/report");
    await openQuestions(page); // the rows arrive after the screen loads the run; the first version counted them at once and read 0
    const all = await page.getByTestId("result-row").count();
    await page.getByTestId("failed-only").check();
    // Polled as one check: the old loop took a snapshot of the rows before WebKit had finished filtering and then waited on rows that were gone (a race in the test, found when the full run timed out at 30 s).
    await expect.poll(() => page.getByTestId("result-row").evaluateAll((els) => els.every((el) => el.getAttribute("data-pass") === "false"))).toBe(true);
    expect(await page.getByTestId("result-row").count()).toBeLessThanOrEqual(all);
  });
  test("a stand-in run does not show green 'Met' for marks it cannot mean anything for", async ({ page }) => {
    // Found by the audit of batch 3: the stand-in model never hands off, yet 'not answered' showed Met, and times showed Met at 0.00 s.
    await useStandInRun(page);
    await page.goto("/report");
    await expect(page.getByTestId("run-note")).toContainText("development run");
    await expect(page.getByTestId("marks-table").getByText("Met", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("marks-table")).toContainText("Not meaningful here");
  });
  test("the per-question table leads with the question, the answer, the cited page and the result, and sits above the extra measures", async ({ page }) => {
    // Design review, 2026-12-13: an eval viewer (promptfoo's) leads with this table; ours had the question and a pass count only.
    await page.goto("/report");
    const table = page.getByTestId("results-table"); await openQuestions(page);
    await expect(table.getByRole("columnheader")).toHaveText(["ID", "Question", "Answer", "Cited page", "Result"]);
    await expect(page.getByTestId("result-row").first()).toBeVisible();
    await expect(page.getByTestId("result-row").first().locator("td").nth(2)).not.toBeEmpty();
    const order = await page.evaluate(() => { const t = document.querySelector('[data-testid="results-table"]')!, d = document.querySelector("details.measures")!; return !!(t.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order, "the table comes after the extra measures").toBe(true);
  });
  test("hashes and version names sit behind 'Run details', and Neurons are explained in plain words", async ({ page }) => {
    await page.goto("/report");
    // The history lists every published run, newest first, so the first Gemma 4 line is its newest run.
    await page.locator("ul.doc-list").getByRole("link").filter({ hasText: "Gemma 4" }).first().click();
    await expect(page.getByTestId("run-summary")).toContainText("Gemma 4");
    const details = page.getByTestId("run-meta");
    await expect(details.locator("summary")).toHaveText("Run details");
    expect(await details.evaluate((el) => (el as HTMLDetailsElement).open), "Run details starts closed").toBe(false);
    const visible = await page.locator("main").evaluate((m) => { const c = m.cloneNode(true) as HTMLElement; c.querySelectorAll("details:not([open]) > *:not(summary)").forEach((e) => e.remove()); return c.innerText; });
    expect(visible, "a hash or prompt version shows at rest").not.toMatch(/\b[0-9a-f]{7,8}\b|\bp1\b/);
    await expect(page.getByTestId("table-note")).toContainText(/1,000 Neurons, its unit of use/);
  });
  test("a run has one date, its UTC day, for every viewer: in the table note, the summary, the history and the details", async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: "America/Los_Angeles", locale: "en-US" });
    const page = await ctx.newPage();
    for (const run of (await (await page.request.get("/results/index.json")).json()) as { id: string; time_utc: string }[]) {
      const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(run.time_utc));
      await page.goto(`/report/${run.id}`);
      await expect(page.getByTestId("run-summary")).toContainText(`run on ${day}`);
      await expect(page.locator(`ul.doc-list a[href="/report/${run.id}"]`)).toContainText(`${day}, ${run.time_utc.slice(11, 16)} UTC`);
      await expect(page.getByTestId("run-meta")).toContainText(`${day}, ${run.time_utc.slice(11, 16)} UTC`);
      await expect(page.locator("main")).not.toContainText(/P[SD]T|GMT/);
    }
    await ctx.close();
  });
  test("a run address that does not exist says so, instead of showing another run under it", async ({ page }) => {
    await page.goto("/report/19990101-0000-nope");
    await expect(page.getByTestId("error-message")).toContainText("no test run with that address");
    await expect(page.getByTestId("marks-table")).toHaveCount(0);
  });
  test("a failed pass mark is shown in plain words, beside the bar", async ({ page }) => {
    await page.goto("/report");
    for (const row of await page.getByTestId("mark-row").all()) await expect(row).toContainText(/bar|or more|or less|every|0|100%/i);
  });
  test("the raw results can be downloaded", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("download-json")).toHaveAttribute("href", /\.json/);
  });

  test.describe("the published release runs (D-63: the working model's run is the result, the free demo model's run sits beside it)", () => {
    const runs = async (page: import("@playwright/test").Page) => (await (await page.request.get("/results/index.json")).json()) as { id: string; model: string; release: boolean }[];

    test("the report opens on the working model's release run, named in plain words, with no development-run notice", async ({ page }) => {
      await page.goto("/report");
      await expect(page.getByTestId("run-summary")).toContainText("Claude Sonnet");
      await expect(page.getByTestId("run-summary")).not.toContainText("claude-code");
      await expect(page.getByTestId("run-summary")).toContainText("40 test questions, 3 runs each");
      await expect(page.getByTestId("run-note")).toHaveCount(0);
      await expect(page.getByTestId("marks-table").getByRole("columnheader").nth(2)).toContainText("Claude Sonnet 5.6");
      await expect(page.getByTestId("marks-table").getByRole("columnheader").nth(2)).toContainText("Paid model");
    });
    // Since 2 January 2027 the rows on cost, speed and log entries are out of the table, on every run; each run keeps its own figures in the small line under it.
    test("every run shows the same three pass marks, its own top lines and its own figures for the rows that were taken out", async ({ page }) => {
      const marks = "(4 seconds, 8 seconds, US$0.55)", were = "Their pass marks were 4 seconds, 8 seconds, US$0.55 and every question;", out = "The rows were taken out on 2 January 2027.";
      const claude = `Claude takes 4.5 seconds for a typical answer and 10.1 seconds or less for 19 of 20, without the search. 1,000 questions cost about US$22. Measured on 255 other questions on 2 January 2027. These missed their pass marks ${marks}, and the rows were taken out that day. So was the row on log entries: 80 of 80 were complete on 31 December 2026, on the version before this one.`;
      const before = `Claude took 4.9 seconds for a typical answer and 14.0 seconds or less for 19 of 20. The cost of 1,000 questions was about US$24. Measured on 74 answers to 70 other questions on 30 December 2026. These missed their pass marks ${marks}, and the rows were taken out on 2 January 2027. So was the row on log entries, which this run did not measure.`;
      const gemma4 = `Gemma 4 26B, which ran the live demo then, took 2.64 seconds for a typical answer and 5.95 seconds or less for 19 of 20. The cost of 1,000 questions was US$0.25. 120 of 120 log entries were complete. ${were} all were met. ${out} The run on Claude did not measure these.`;
      const gemma3 = `Gemma 4 26B, which ran the live demo then, took 2.82 seconds for a typical answer and 8.71 seconds or less for 19 of 20. The cost of 1,000 questions was US$0.23. 120 of 120 log entries were complete. ${were} the one of 8 seconds was missed. ${out} The run on Claude did not measure these.`;
      const EXPECTED: Record<string, [string, string, string]> = {
        "2027-01-02T09:37": ["22 of 25", "14 of 15", claude], "2027-01-02T08:29": ["22 of 25", "14 of 15", claude], "2026-12-30T17:20": ["25 of 25", "15 of 15", before], "2026-12-30T17:07": ["24 of 25", "14 of 15", before],
        "2026-12-18T00:11": ["21 of 25", "15 of 15", gemma4], "2026-12-17T17:00": ["24 of 25", "15 of 15", gemma4], "2026-12-17T15:06": ["20 of 25", "15 of 15", gemma3], "2026-12-17T08:58": ["24 of 25", "15 of 15", gemma3],
      };
      const index = (await (await page.request.get("/results/index.json")).json()) as { id: string; time_utc: string }[];
      expect(index).toHaveLength(Object.keys(EXPECTED).length);
      for (const r of index) {
        const [right, others, note] = EXPECTED[r.time_utc.slice(0, 16)]!, newest = r === index[0];
        await page.goto(`/report/${r.id}`);
        await expect(page.getByTestId("mark-row").locator("th")).toHaveText([/^Questions answered correctly/, /^Questions left unanswered/, /^Quotes shown/]);
        await expect(page.getByTestId("report-summary").getByRole("listitem")).toHaveText([
          `${right} questions with an answer in the documents were answered correctly, each with a right page (needed: 23).${newest ? " The other three were right too, but also cited a page outside the accepted list." : ""}`,
          `${others} questions that should not be answered were left unanswered or passed to a person (needed: 15).${newest ? " The miss: asked for a price the documents don't give, one answer in three said so, then named the call-out fee." : ""}`,
          "0 quotes were shown that are not on their page."]);
        await expect(page.getByTestId("table-note")).toContainText(note);
        await expect(page.getByTestId("marks-table")).not.toContainText(/not measured|not checked|log entry|US\$|\d s\b/i);
      }
    });
    test("the site's file holds the same words as this page: the line under the table, the sentences on the misses and the names of the rows", async ({ page }) => {
      const site = JSON.parse(readFileSync("docs/release/release-report.json", "utf8")) as { measured_apart: { note: string }; runs: { marks: { label: string }[]; misses_in_short: { answered: string; left_unanswered: string } }[] };
      await page.goto("/report");
      await expect(page.getByTestId("table-note")).toHaveText(site.measured_apart.note);
      await expect(page.getByTestId("mark-row").locator("th")).toHaveText(site.runs[0]!.marks.map((m) => m.label));
      for (const s of Object.values(site.runs[0]!.misses_in_short)) await expect(page.getByTestId("report-summary")).toContainText(s);
    });
    test("the run history lists both runs and the demo model's run opens with its own marks and its role", async ({ page }) => {
      await page.goto("/report");
      const history = page.locator("ul.doc-list");
      // Every published run is listed, newest first (the earlier prompt versions stay as history); the newest of each model is the one the checks below open.
      await expect(history.getByRole("link")).toHaveCount((await runs(page)).filter((r) => r.release).length);
      await expect(history).toContainText("Claude Sonnet");
      await expect(history).toContainText("Gemma 4");
      // The history line must say what the run's own page says: the working model's run is judged on its answer marks.
      const sonnet = history.getByRole("link").filter({ hasText: "Claude Sonnet 5.6" });
      await expect(sonnet.nth(0), "2 January, with the price rule: 22 of 25 and 14 of 15").toContainText("Missed at least one pass mark for its answers");
      await expect(sonnet.nth(1), "2 January, before the price rule").toContainText("Missed at least one pass mark for its answers");
      await expect(sonnet.nth(2), "30 December, 25 of 25 and 15 of 15").toContainText("Met every pass mark for its answers");
      await expect(sonnet.nth(3), "the run before that fix stays").toContainText("Missed at least one pass mark for its answers");
      await expect(history.getByRole("link").filter({ hasText: "Claude Sonnet 5.5" }).first()).toContainText("Met every pass mark for its answers");
      await expect(history.getByRole("link").filter({ hasText: "Gemma 4" }).first()).toContainText("Missed at least one pass mark");
      await history.getByRole("link").filter({ hasText: "Gemma 4" }).first().click();
      await expect(page.getByTestId("run-summary")).toContainText("Gemma 4");
      await expect(page.getByTestId("marks-table")).toContainText("Free model");
      await expect(page.locator(".toolbar h2")).toHaveText("Every question, answered by Gemma 4 26B");
    });
    test("the stand-in development run is not in the published list", async ({ page }) => {
      for (const r of await runs(page)) expect(r.model, "a stand-in run on the public report").not.toMatch(/^fake/);
    });
  });
});
