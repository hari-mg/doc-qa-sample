import { expect } from "@playwright/test";
import { test, useStandInRun } from "./helpers.ts";

test.describe("Test report (SPEC section 4, 7.3)", () => {
  test("test report shows the marks and the per-question table", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("marks-table")).toBeVisible();
    await expect(page.getByTestId("mark-row")).toHaveCount(7);
    await expect(page.getByTestId("run-meta")).toContainText(/model/i);
    await expect(page.getByTestId("run-meta")).toContainText(/dataset/i);
    await expect(page.getByTestId("result-row").first()).toBeVisible();
  });
  test("the failed-only filter shows only failed questions", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("result-row").first()).toBeVisible(); // the rows arrive after the screen loads the run; the first version counted them at once and read 0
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
    // Control room, 2026-12-13: an eval viewer (promptfoo's) leads with this table; ours had the question and a pass count only.
    await page.goto("/report");
    const table = page.getByTestId("results-table");
    await expect(table.getByRole("columnheader")).toHaveText(["ID", "Question", "Answer", "Cited page", "Result"]);
    await expect(page.getByTestId("result-row").first()).toBeVisible();
    await expect(page.getByTestId("result-row").first().locator("td").nth(2)).not.toBeEmpty();
    const order = await page.evaluate(() => { const t = document.querySelector('[data-testid="results-table"]')!, d = document.querySelector("details.measures")!; return !!(t.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order, "the table comes after the extra measures").toBe(true);
  });
  test("hashes and version names sit behind 'Run details', and Neurons are explained in plain words", async ({ page }) => {
    // Neurons describe the free demo model's cost, so they are explained on its run (the report opens on the working model's).
    await page.goto("/report");
    // The history lists every published run, newest first, so the first Gemma 4 line is its newest run.
    await page.locator("ul.doc-list").getByRole("link").filter({ hasText: "Gemma 4" }).first().click();
    await expect(page.getByTestId("run-summary")).toContainText("Gemma 4");
    const details = page.getByTestId("run-meta");
    await expect(details.locator("summary")).toHaveText("Run details");
    expect(await details.evaluate((el) => (el as HTMLDetailsElement).open), "Run details starts closed").toBe(false);
    const visible = await page.locator("main").evaluate((m) => { const c = m.cloneNode(true) as HTMLElement; c.querySelectorAll("details:not([open]) > *:not(summary)").forEach((e) => e.remove()); return c.innerText; });
    expect(visible, "a hash or prompt version shows at rest").not.toMatch(/\b[0-9a-f]{7,8}\b|\bp1\b/);
    await expect(page.getByTestId("neurons-note")).toContainText(/Neurons are/);
  });
  test("the run time is shown in the viewer's own time zone", async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: "Asia/Kolkata", locale: "en-GB" });
    const page = await ctx.newPage();
    await page.goto("/report");
    await expect(page.getByTestId("run-summary")).toContainText(/GMT\+5:30/);
    await expect(page.getByTestId("run-summary")).not.toContainText(/UTC/);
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
      await expect(page.getByTestId("run-summary")).toContainText("held-out");
      await expect(page.getByTestId("run-note")).toHaveCount(0);
      await expect(page.getByTestId("run-role")).toContainText("working model");
    });
    test("a working-model run leaves the cost, speed and log marks to the demo run instead of showing them as met or missed", async ({ page }) => {
      await page.goto("/report");
      const rows = page.getByTestId("mark-row");
      await expect(rows).toHaveCount(7);
      await expect(rows.filter({ hasText: "Measured on the demo run" })).toHaveCount(4);
      await expect(page.getByTestId("marks-table")).not.toContainText("not checked");
      await expect(rows.filter({ hasText: "Median cost" })).not.toContainText("0.0");
      expect(await page.locator(".marks:not(.results) .pill.fail").count(), "a red pill on a mark that run cannot measure").toBe(0);
      await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: "Every answer mark is met" })).toHaveCount(1);
    });
    test("the Neurons note belongs to the demo model's run only", async ({ page }) => {
      await page.goto("/report");
      await expect(page.getByTestId("neurons-note")).toHaveCount(0);
      const demo = (await runs(page)).find((r) => r.release && !r.model.startsWith("claude-code"))!;
      expect(demo, "a published demo-model release run").toBeTruthy();
      await page.goto(`/report/${demo.id}`);
      await expect(page.getByTestId("neurons-note")).toContainText(/Neurons are/);
    });
    test("the run history lists both runs and the demo model's run opens with its own marks and its role", async ({ page }) => {
      await page.goto("/report");
      const history = page.locator("ul.doc-list");
      // Every published run is listed, newest first (the earlier prompt versions stay as history); the newest of each model is the one the checks below open.
      await expect(history.getByRole("link")).toHaveCount((await runs(page)).filter((r) => r.release).length);
      await expect(history).toContainText("Claude Sonnet");
      await expect(history).toContainText("Gemma 4");
      // The history line must say what the run's own page says: the working model's run is judged on its answer marks.
      await expect(history.getByRole("link").filter({ hasText: "Claude Sonnet" }).first()).toContainText("Every answer mark met");
      await expect(history.getByRole("link").filter({ hasText: "Gemma 4" }).first()).toContainText("Not every pass mark met");
      await history.getByRole("link").filter({ hasText: "Gemma 4" }).first().click();
      await expect(page.getByTestId("run-summary")).toContainText("Gemma 4");
      await expect(page.getByTestId("run-role")).toContainText("free model");
      await expect(page.getByTestId("mark-row").filter({ hasText: "Measured on the demo run" })).toHaveCount(0);
      await expect(page.getByTestId("marks-table")).toContainText("complete log row");
    });
    test("the stand-in development run is not in the published list", async ({ page }) => {
      for (const r of await runs(page)) expect(r.model, "a stand-in run on the public report").not.toMatch(/^fake/);
    });
  });
});
