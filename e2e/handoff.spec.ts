import { expect } from "@playwright/test";
import { test, openAsk, tapExample } from "./helpers.ts";

test.describe("hand-off (SPEC 3.3)", () => {
  test("hand-off card and the Staff inbox (demo)", async ({ page }) => {
    await openAsk(page);
    await tapExample(page, "Talk to a person");
    const card = page.getByTestId("handoff-card");
    await expect(card).toContainText("I'll pass this to the support team.");
    await expect(card).toContainText("This is a demo, so it stops at the Staff inbox here. For a real company it reaches the team's helpdesk, with the conversation.");
    await card.getByRole("link", { name: /staff inbox \(demo\)/i }).click();
    await expect(page).toHaveURL(/\/inbox/);
    await expect(page.getByTestId("inbox-card").filter({ hasNot: page.getByTestId("example-label") })).toHaveCount(1);
    await expect(page.getByTestId("example-label")).toHaveCount(3);
  });
  test("an empty inbox says how to try it in one quiet line, not a box, because the examples already fill the list", async ({ page }) => {
    // Control room, round 3: the empty-state box showed above three example cards; it is for an empty list only.
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-empty-hint")).toHaveText("None from you yet. To send one, ask “I want to talk to a person”.");
    await expect(page.locator("main .notice")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /examples/i })).toBeVisible();
  });
  test("the privacy line says it in plain words, with no 'random id'", async ({ page }) => {
    await page.goto("/inbox");
    await expect(page.getByTestId("help")).toContainText("Only this browser can see yours, and they are deleted after 30 days.");
    await expect(page.locator("main")).not.toContainText(/random id/i);
  });
  test("a card opens to its detail: why it was handed off, what the visitor asked, what the assistant said, and no buttons that are not built", async ({ page }) => {
    // Control room, round 3: tapping a card should open its detail; Assign and Reply are not built, so they are not shown.
    await page.goto("/inbox");
    const card = page.getByTestId("inbox-card").first();
    await expect(card.locator("details")).not.toHaveAttribute("open", "");
    await card.locator("summary").click();
    await expect(card.getByTestId("card-why")).toContainText(/handed off/i);
    await expect(card.getByTestId("card-visitor").first()).not.toBeEmpty();
    await expect(card.getByTestId("card-assistant").first()).not.toBeEmpty();
    await expect(card.getByTestId("card-pages")).toBeVisible();
    await expect(page.getByRole("button", { name: /assign|reply|resolve|close/i })).toHaveCount(0);
    expect(await card.locator("summary .chev").count(), "a chevron shows the row opens").toBe(1);
  });
});
