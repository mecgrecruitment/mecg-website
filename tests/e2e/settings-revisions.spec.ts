import { expect, test } from "@playwright/test";

test("outdated cycle editors retain copyable drafts and cannot replay their writes", async ({ page }) => {
  const changes: { action: string; expectedRevision: string }[] = [];
  await page.route("**/api/admin/rush", async (route) => {
    changes.push(route.request().postDataJSON());
    await route.fulfill({ status: 409, json: { error: "The saved version changed. Copy your edits." } });
  });
  await page.goto("/apply/test-harness/operations?settings=review");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const prompt = page.getByRole("textbox", { name: "Prompt", exact: true });
  await prompt.fill("What did your team change?");
  await page.getByRole("button", { name: "Save questions" }).click();
  await expect(page.getByRole("button", { name: "Reload saved questions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save questions" })).toHaveCount(0);
  await expect(prompt).toHaveValue("What did your team change?");
  await expect(prompt).toBeEnabled();
  await expect(prompt).not.toBeEditable();
  const date = page.locator('input[name="opensAt"]');
  await date.fill("2027-01-05T14:30");
  await page.getByRole("button", { name: "Save application window" }).click();
  await expect(page.getByRole("button", { name: "Reload saved dates" })).toBeVisible();
  await expect(date).toHaveValue("2027-01-05T14:30");
  await expect(date).not.toBeEditable();
  await expect(page.getByRole("button", { name: "Save application window" })).toHaveCount(0);
  expect(changes.map(({ action, expectedRevision }) => [action, expectedRevision])).toEqual([
    ["SET_APPLICATION_QUESTIONS", "b".repeat(64)],
    ["SET_CYCLE_WINDOW", "a".repeat(64)],
  ]);
});
