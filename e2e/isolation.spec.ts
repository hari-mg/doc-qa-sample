import { expect } from "@playwright/test";
import { test, openAsk, tapExample } from "./helpers.ts";

test("a second browser sees none of the first one's conversation or hand-offs", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await openAsk(a);
  await tapExample(a, "Talk to a person");
  await a.goto("/inbox");
  await expect(a.getByTestId("inbox-card").filter({ hasNot: a.getByTestId("example-label") })).toHaveCount(1);
  const b = await (await browser.newContext()).newPage();
  await b.goto("/inbox");
  await expect(b.getByTestId("inbox-card").filter({ hasNot: b.getByTestId("example-label") })).toHaveCount(0);
  await expect(b.getByTestId("example-label")).toHaveCount(3);
  await openAsk(b);
  await expect(b.getByTestId("answer")).toHaveCount(0);
  // and the first browser still has its own
  await a.goto("/inbox");
  await expect(a.getByTestId("inbox-card").filter({ hasNot: a.getByTestId("example-label") })).toHaveCount(1);
});
