import { expect, test } from "@playwright/test";

test("the demo links to the public case and back to Tone Simulator", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Engineering case study" }).click();
  await expect(page).toHaveURL(/\/engineering\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Why only Tone Simulator calls a model");
  await page.getByRole("link", { name: "Try Tone Simulator" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tone Simulator");
});
