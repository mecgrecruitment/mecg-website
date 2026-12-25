import { expect, test } from "@playwright/test";

test("Board evidence stays available and decision input survives section toggles", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/apply/test-harness/reading");
  await expect(page.locator("[data-application-harness-ready='true']")).toHaveCount(1);
  const application = page.getByRole("region", { name: "Application responses" });
  const rationale = page.getByRole("textbox", { name: "Decision rationale" });
  await rationale.fill("Observations retained while consulting the original application.");
  await page.getByText("Decision & approvals", { exact: true }).click();
  await expect(rationale).toBeHidden();
  await expect(application).toBeVisible();
  await page.getByText("Activity history", { exact: true }).click();
  await expect(page.getByText("Fictional application submitted.", { exact: true })).toBeVisible();
  await page.getByText("Decision & approvals", { exact: true }).click();
  await expect(rationale).toHaveValue("Observations retained while consulting the original application.");
  await page.getByRole("link", { name: "Resume", exact: true }).click();
  await page.locator("#resume summary").click();
  await expect(page.getByText("No resume attached to this fictional application.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("narrow reading shortcuts keep the review draft while moving between sections", { tag: "@phone" }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/apply/test-harness/reading");
  await expect(page.locator("[data-application-harness-ready='true']")).toBeAttached();
  const jump = page.getByRole("link", { name: "Review & decision" });
  const prompt = page.getByRole("heading", { name: "Describe a difficult team decision." });
  const answer = page.locator(".reading-answer").first();
  const rationale = page.getByRole("textbox", { name: "Decision rationale" });
  await expect(prompt).toBeInViewport();
  expect(await answer.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  await jump.click();
  await expect(rationale).toBeInViewport();
  await rationale.fill("Observe how the group arrived at the decision.");
  await page.getByRole("link", { name: "Application", exact: true }).click();
  await expect(prompt).toBeInViewport();
  await jump.click();
  await expect(rationale).toHaveValue("Observe how the group arrived at the decision.");
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
