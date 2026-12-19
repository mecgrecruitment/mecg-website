import { expect, test } from "@playwright/test";

test("a rush-sized roster bounds rendered rows while search and bulk review cover the full filter", async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?large=1");
  const roster = page.getByRole("table", { name: "All applicants" });
  const rosterRows = roster.locator("tbody").getByRole("row");
  await expect(rosterRows).toHaveCount(30);
  await expect(page.getByText("1–30 of 154 matches")).toBeVisible();

  const pagination = page.getByRole("navigation", { name: "Applicant roster pages" });
  await pagination.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("31–60 of 154 matches")).toBeVisible();
  const dossier = roster.getByRole("link", { name: "Open file for Synthetic 028" });
  const href = await dossier.getAttribute("href");
  const returnTo = new URL(href!, "https://test.invalid").searchParams.get("returnTo");
  expect(new URL(returnTo!, "https://test.invalid").searchParams.get("page")).toBe("2");

  await page.getByRole("searchbox", { name: "Search applicants by name or contact" }).fill("Synthetic 15");
  await expect(rosterRows).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Open file for Synthetic 151" })).toBeVisible();
  await page.getByRole("searchbox").clear();
  await expect(page.getByText("1–30 of 154 matches")).toBeVisible();
  await page.getByRole("button", { name: "Select all eligible matches" }).click();
  await expect(page.getByText("152 selected")).toBeVisible();
  await expect(page.getByText(/124 hidden/)).toBeVisible();
});

test("evaluation follow-up prioritizes open interviews and links to the selected cycle", async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?large=1");
  const followUp = page.getByRole("region", { name: "Evaluation follow-up" });
  await expect(followUp).toContainText("33 of 46 assigned evaluations submitted");
  await expect(followUp.getByRole("link").first()).toHaveAttribute("href", "/admin/rounds/live?cycleId=synthetic-cycle#round-assignments");
  await expect(followUp.getByRole("link").first()).toContainText("8 evaluations open");
  await expect(followUp.getByRole("link", { name: /Review screening assignments/ })).toHaveAttribute("href", "/admin/screening?cycleId=synthetic-cycle");
  await expect(followUp.getByText("Frozen round")).toHaveCount(0);
});

test("successive attention links replace conflicting roster filters and preserve explicit hidden selection", async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const queueRequests: string[] = [];
  const pathname = new URL(page.url()).pathname;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === pathname) queueRequests.push(request.url());
  });
  await page.getByRole("checkbox", { name: "Select Eligible Example" }).check();
  await page.getByRole("searchbox", { name: "Search applicants" }).fill("Eligible");
  await page.getByRole("link", { name: "New submissions", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("SUBMITTED");
  await expect(page.getByRole("searchbox", { name: "Search applicants" })).toHaveValue("");
  await expect(page.getByText("Submitted Example", { exact: true })).toBeVisible();
  await expect(page.getByText("Final Example", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "By stage", exact: true }).click();
  await expect(page.getByRole("region", { name: "Applicants by stage" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search applicants" }).fill("No match");
  await page.getByRole("link", { name: "In final review", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("FINAL_REVIEW");
  await expect(page.getByRole("button", { name: "All applicants", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Final Example", { exact: true })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search applicants" })).toHaveValue("");
  await page.getByRole("searchbox", { name: "Search applicants" }).fill("No match again");
  await page.getByRole("link", { name: "In final review", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search applicants" })).toHaveValue("");
  await expect(page.getByText("Final Example", { exact: true })).toBeVisible();
  await expect(page.getByText(/1 selected/).first()).toBeVisible();
  await expect(page.getByText(/1 hidden/).first()).toBeVisible();
  await page.getByRole("link", { name: "Missing resumes", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Resume", exact: true })).toHaveValue("MISSING");
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("ALL");
  await expect(page.getByText("Submitted Example", { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("cycleId")).toBe("synthetic-cycle");
  await expect(page.locator("#applicants")).toBeFocused();
  await page.goBack();
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("FINAL_REVIEW");
  await page.goForward();
  await expect(page.getByRole("combobox", { name: "Resume", exact: true })).toHaveValue("MISSING");
  await page.waitForLoadState("networkidle");
  expect(queueRequests).toEqual([]);

});

test("Home snoozes work for the current viewer, restores it early, and resurfaces it at the deadline", async ({ page }) => {
  const now = new Date("2026-12-19T15:00:00Z");
  const deadline = now.getTime() + 20 * 60 * 1000;
  const harness = `/apply/test-harness/pipeline-navigation?needs=${deadline}`;
  await page.clock.install({ time: now });
  await page.goto(harness);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const queue = page.getByRole("region", { name: "Needs you" });
  const review = queue.getByRole("button", { name: "Snooze Synthetic assigned review" });
  const reimbursements = queue.getByRole("button", { name: "Snooze Synthetic reimbursements" });

  await review.click();
  await expect(review).toHaveCount(0);
  await expect(queue.getByRole("heading")).toBeFocused();
  await expect(queue.getByRole("status")).toHaveText("Snoozed until the task deadline in this browser.");
  await reimbursements.click();
  await expect(queue.getByRole("status")).toHaveText("Snoozed for 1 hour in this browser.");

  await page.goto(`${harness}&alternateViewer=1`);
  await expect(review).toBeVisible();
  await expect(reimbursements).toBeVisible();

  await page.goto(harness);
  await expect(queue.getByText("Snoozed (2)", { exact: true })).toBeVisible();
  await queue.getByText("Snoozed (2)", { exact: true }).click();
  await queue.getByRole("button", { name: "Restore Synthetic reimbursements" }).click();
  await expect(reimbursements).toBeVisible();
  await expect(review).toHaveCount(0);

  await page.clock.fastForward(21 * 60 * 1000);
  await expect(review).toBeVisible();
  await review.click();
  await expect(queue.getByRole("alert")).toHaveText("This task is already due.");
  await expect(review).toBeVisible();
});
