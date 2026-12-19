import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const harness = "/apply/test-harness/evaluation";

test("a reviewer can download the attached file without leaving the rubric", async ({ page }) => {
  await page.route("**/api/member/evaluations/synthetic-evaluation/documents/synthetic-file", (route) => route.fulfill({
    status: 200,
    headers: { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="Synthetic evidence"' },
    body: "Synthetic evidence",
  }));
  await page.goto(`${harness}?submission=ready`);

  const files = page.getByRole("region", { name: "Submission files" });
  const downloadLink = files.getByRole("link", { name: /^Download Synthetic-/ });
  await expect(downloadLink).toBeVisible();
  const box = await downloadLink.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error("Submission download was not rendered inside a viewport");
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.height).toBeGreaterThanOrEqual(44);

  const [download] = await Promise.all([page.waitForEvent("download"), downloadLink.click()]);
  expect(download.suggestedFilename()).toBe("Synthetic evidence");
  expect(await readFile(await download.path(), "utf8")).toBe("Synthetic evidence");
  await expect(page.getByRole("heading", { name: "Synthetic evaluation verification" })).toBeVisible();
});

test("an empty submission and a read failure have distinct messages", async ({ page }) => {
  await page.goto(`${harness}?submission=empty`);
  await expect(page.getByRole("region", { name: "Submission files" })).toContainText("No files are available.");
  await page.goto(`${harness}?submission=unavailable`);
  await expect(page.getByRole("region", { name: "Submission files" })).toContainText("Reload this review to try again.");
});
