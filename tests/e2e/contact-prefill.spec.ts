import { expect, test } from "@playwright/test";

test("the contact form is in the page before any script runs", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const response = await page.goto("/contact");
  expect(response?.headers()["cache-control"]).not.toContain("no-store");
  await expect(page.getByLabel("Subject", { exact: true })).toBeVisible();
  await context.close();
});

test("a direct link fills the contact form, and leaving the link keeps what was typed", async ({ page }) => {
  await page.goto("/contact?subject=Data%20project%20inquiry&question=Who%20are%20our%20guests%3F");
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue("Data project inquiry");
  await expect(page.getByText("Your question · Data", { exact: true })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Dana");
  await page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "Contact Us" }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.locator(".rush-contact-question")).toHaveCount(0);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Dana");
});
