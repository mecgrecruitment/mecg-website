import { expect, test } from "@playwright/test";

test("a rush-sized roster bounds rendered rows while search and bulk review cover the full filter", async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?large=1");
  const roster = page.getByRole("list", { name: "All applicants" });
  await expect(roster.getByRole("listitem")).toHaveCount(30);
  await expect(page.getByText("1–30 of 154 matches")).toBeVisible();

  const pagination = page.getByRole("navigation", { name: "Applicant roster pages" });
  await pagination.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("31–60 of 154 matches")).toBeVisible();
  const dossier = roster.getByRole("link", { name: "Synthetic 028", exact: true });
  const href = await dossier.getAttribute("href");
  const returnTo = new URL(href!, "https://test.invalid").searchParams.get("returnTo");
  expect(new URL(returnTo!, "https://test.invalid").searchParams.get("page")).toBe("2");

  await page.getByRole("searchbox", { name: "Search applicants by name, contact, or major" }).fill("Synthetic 15");
  await expect(roster.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Synthetic 151", exact: true })).toBeVisible();
  await page.getByRole("searchbox").clear();
  await expect(page.getByText("1–30 of 154 matches")).toBeVisible();
  await page.getByRole("button", { name: "Select all eligible matches" }).click();
  await expect(page.getByText("152 selected")).toBeVisible();
  await expect(page.getByText(/124 hidden/)).toBeVisible();
});

test("compact roster keeps the active filters visible while preserving selected applicants", { tag: "@phone" }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const filters = page.getByRole("button", { name: "Filters and sort" });
  const status = page.getByRole("combobox", { name: "Status", exact: true });
  const roster = page.getByRole("list", { name: "All applicants" });
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(status).toBeHidden();
  await roster.getByRole("checkbox", { name: "Select Eligible Example" }).check();
  await filters.click();
  await status.selectOption("SUBMITTED");
  await page.getByRole("combobox", { name: "Resume", exact: true }).selectOption("MISSING");
  await page.getByRole("combobox", { name: "Sort", exact: true }).selectOption("OLDEST");
  await filters.click();
  await expect(status).toBeHidden();
  await expect(page.getByText("Submitted · Missing resume · Oldest first", { exact: true })).toBeVisible();
  await expect(roster.getByRole("listitem")).toHaveCount(1);
  await expect(roster).toContainText("Submitted Example");
  await expect(page.getByText(/1 hidden/).first()).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(roster.getByRole("checkbox", { name: "Select Eligible Example" })).toBeChecked();
  await expect(roster.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("searchbox").fill("no results");
  await expect(page.getByText("No applicants match these filters.")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("evaluation follow-up prioritizes open interviews and links to the selected cycle", async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?large=1");
  const followUp = page.getByRole("region", { name: "Evaluations" });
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
  const openFilters = async () => {
    const toggle = page.getByRole("button", { name: "Filters and sort" });
    if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  };
  await page.getByRole("link", { name: "New submissions", exact: true }).click();
  await openFilters();
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("SUBMITTED");
  await expect(page.getByRole("searchbox", { name: "Search applicants" })).toHaveValue("");
  await expect(page.getByText("Submitted Example", { exact: true })).toBeVisible();
  await expect(page.getByText("Final Example", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "By stage", exact: true }).click();
  await expect(page.getByRole("region", { name: "Applicants by stage" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search applicants" }).fill("No match");
  await page.getByRole("link", { name: "In final review", exact: true }).click();
  await expect(page.getByRole("list", { name: "All applicants" })).toBeVisible();
  await openFilters();
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("FINAL_REVIEW");
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true");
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

test("wide queue links filter the roster in place and show the active queue", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const queues = page.getByRole("navigation", { name: "Review queues" });
  await expect(queues.getByRole("link", { name: /All applicants/ })).toHaveAttribute("aria-current", "true");
  await queues.getByRole("link", { name: /Needs eligibility review/ }).click();
  await expect(queues.getByRole("link", { name: /Needs eligibility review/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("SUBMITTED");
  const roster = page.getByRole("list", { name: "All applicants" });
  await expect(roster.getByRole("listitem")).toHaveCount(1);
  await expect(roster.getByRole("link", { name: "Submitted Example", exact: true })).toHaveAttribute("href", /returnTo=%2Fadmin%3Ffilter%3DSUBMITTED/);
  await queues.getByRole("link", { name: /All applicants/ }).click();
  await expect(roster.getByRole("listitem")).toHaveCount(3);
});

test("the compact queue picker shares search, selection and history with the wide links", { tag: "@phone" }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const picker = page.getByRole("combobox", { name: "Review queue", exact: true });
  const selected = page.getByRole("checkbox", { name: "Select Eligible Example" });
  const search = page.getByRole("searchbox", { name: "Search applicants" });
  await expect(picker).toHaveValue("ALL");
  await selected.check();
  await search.fill("Eligible");
  await picker.selectOption("SUBMITTED");
  await expect(search).toHaveValue("");
  await expect(page.getByRole("link", { name: "Submitted Example", exact: true })).toBeVisible();
  await expect(page.getByText(/1 hidden/).first()).toBeVisible();
  await expect(page.locator("#applicants")).toBeFocused();
  await picker.selectOption("MISSING_RESUME");
  await expect(page).toHaveURL(/filter=MISSING_RESUME#applicants/);
  await page.goBack();
  await expect(picker).toHaveValue("SUBMITTED");
  await page.goForward();
  await expect(picker).toHaveValue("MISSING_RESUME");
  await picker.selectOption("ALL");
  await expect(selected).toBeChecked();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("navigation", { name: "Review queues" }).getByRole("link", { name: /All applicants/ })).toHaveAttribute("aria-current", "true");
  await expect(selected).toBeChecked();
});

test("a stage can open its own review without a preselected roster and cancel without writing", async ({ page }) => {
  let writes = 0;
  await page.route("**/api/admin/rush", (route) => { writes++; return route.abort(); });
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle&view=PIPELINE&stage=ELIGIBLE");
  const trigger = page.getByRole("button", { name: "Review all 1 for Speed Dating" });
  await expect(page.getByRole("navigation", { name: "Review queues" })).toHaveCount(0);
  await trigger.click();
  const review = page.getByRole("region", { name: "Review advancement to Speed Dating" });
  await expect(review).toBeFocused();
  await expect(review.getByRole("link", { name: "Eligible Example" })).toBeVisible();
  await expect(review.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Review advancement", exact: true })).toHaveCount(0);
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(trigger).toBeFocused();
  await expect(review).toHaveCount(0);
  expect(writes).toBe(0);
});

test("the stage view shows one stage at a time and keeps the full board available", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("button", { name: "By stage", exact: true }).click();
  const board = page.getByRole("region", { name: "Applicants by stage" });
  const picker = board.getByRole("group", { name: "Show stage" });
  const select = board.getByRole("combobox", { name: "Show stage" });
  // Wide rosters show a button per stage; phones use a single select.
  await expect(board.getByRole("heading", { name: "Submitted", exact: true })).toBeVisible();
  const chooseStage = async (label: string, value: string) => {
    if (await select.isVisible()) await select.selectOption(value);
    else await picker.getByRole("button", { name: new RegExp(label) }).click();
  };
  if (await select.isVisible()) await expect(select).toHaveValue("SUBMITTED");
  else await expect(picker.getByRole("button", { name: /Submitted/ })).toHaveAttribute("aria-pressed", "true");
  await expect(board.getByRole("link", { name: "Submitted Example" })).toBeVisible();
  await expect(board.getByRole("link", { name: "Final Example" })).toHaveCount(0);

  // An unpinned stage should follow matches rather than show an empty lane.
  await page.getByRole("searchbox").first().fill("eligible@example.invalid");
  await expect(board.getByRole("link", { name: "Eligible Example" })).toBeVisible();
  await expect(board.getByText("eligible@example.invalid", { exact: true })).toBeVisible();
  await expect(board.getByText("Engineering", { exact: true })).toBeVisible();
  await page.getByRole("searchbox").first().clear();

  await chooseStage("Up for a vote", "FINAL_REVIEW");
  await expect(board.getByRole("heading", { name: "Up for a vote" })).toBeInViewport();
  await expect(board.getByRole("link", { name: "Final Example" })).toHaveAttribute("href", /stage%3DFINAL_REVIEW/);
  await expect(board.getByRole("link", { name: "Submitted Example" })).toHaveCount(0);

  await chooseStage("All stages", "ALL");
  await expect(board.getByRole("group", { name: "All stages" })).toBeVisible();
  await expect(board.getByRole("link", { name: "Final Example" })).toBeVisible();
  await expect(board.getByRole("link", { name: "Submitted Example" })).toBeVisible();
});

test("all-stage scrolling stays inside the board with enabled stage selectors", { tag: "@phone" }, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/apply/test-harness/pipeline-navigation?stageControls=1&cycleId=synthetic-cycle&view=PIPELINE&stage=ALL");
  const board = page.getByRole("group", { name: "All stages" });
  const group = board.getByRole("article", { name: "Group Case", exact: true });
  const stage = group.getByRole("combobox", { name: "Application status" });
  await expect(stage).toBeVisible();
  expect(await board.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await stage.focus();
  await expect(stage).toBeInViewport();
  expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
});
