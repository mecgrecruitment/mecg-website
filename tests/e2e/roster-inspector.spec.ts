import { expect, test } from "@playwright/test";

const HARNESS = "/apply/test-harness/pipeline-navigation?cycleId=synthetic-cycle";

test("J and K walk the roster, Enter opens the inspector, Esc closes it and returns to the row", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard row navigation is a desktop interaction");
  await page.goto(HARNESS);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const rows = page.getByRole("table", { name: "All applicants" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);

  await rows.first().focus();
  await page.keyboard.press("j");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press("k");
  await expect(rows.nth(1)).toBeFocused();

  await page.keyboard.press("Enter");
  const panel = page.getByRole("complementary", { name: "Applicant preview" });
  await expect(panel).toBeVisible();
  await expect(panel).toBeFocused();
  await expect(panel.getByRole("heading", { name: "Final Example" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("inspect")).toBe("final");
  expect(new URL(page.url()).searchParams.get("cycleId")).toBe("synthetic-cycle");
  await expect(panel.getByRole("link", { name: "Open full dossier" })).toHaveAttribute("href", /\/admin\/applications\/final\?returnTo=/);

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(rows.nth(1)).toBeFocused();
  expect(new URL(page.url()).searchParams.has("inspect")).toBe(false);
});

test("the inspector keeps the list on screen, steps with prev/next and shows only data the viewer may see", async ({ page, isMobile }) => {
  test.skip(isMobile, "Docked layout is desktop only");
  await page.goto(HARNESS);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("table", { name: "All applicants" }).locator("p", { hasText: "Eligible Example" }).click();
  const panel = page.getByRole("complementary", { name: "Applicant preview" });
  await expect(panel).toContainText("Eligible Example");
  await expect(panel).toContainText("Passed application round");
  await expect(panel).toContainText("Accessibility request");
  await expect(panel).toContainText("Resume on file");
  await expect(page.getByRole("table", { name: "All applicants" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Previous" })).toBeDisabled();
  await panel.getByRole("button", { name: "Next" }).click();
  await expect(panel.getByRole("heading", { name: "Final Example" })).toBeVisible();
  await expect(panel).toContainText("3 of 4 submitted");
  await panel.getByRole("button", { name: "Next" }).click();
  await expect(panel.getByRole("heading", { name: "Submitted Example" })).toBeVisible();
  await expect(panel).toContainText("Resume is still missing");
  await expect(panel.getByRole("button", { name: "Next" })).toBeDisabled();
  // K inside the panel steps back without touching the list.
  await panel.getByRole("button", { name: "Previous" }).focus();
  await page.keyboard.press("k");
  await expect(panel.getByRole("heading", { name: "Final Example" })).toBeVisible();
});

test("a deep link opens the inspector on load and survives a reload", async ({ page, isMobile }) => {
  test.skip(isMobile, "Docked layout is desktop only");
  await page.goto(`${HARNESS}&inspect=final`);
  const panel = page.getByRole("complementary", { name: "Applicant preview" });
  await expect(panel.getByRole("heading", { name: "Final Example" })).toBeVisible();
  await page.reload();
  await expect(panel.getByRole("heading", { name: "Final Example" })).toBeVisible();
});

test("on a phone the inspector is a full-screen modal sheet that traps focus and closes with Esc", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Sheet layout is the narrow-screen behaviour");
  await page.goto(`${HARNESS}&inspect=eligible`);
  const sheet = page.getByRole("dialog", { name: "Applicant preview" });
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.width).toBeGreaterThanOrEqual(viewport.width - 1);
  expect(box!.height).toBeGreaterThanOrEqual(viewport.height - 1);
  for (let step = 0; step < 8; step++) await page.keyboard.press("Tab");
  expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("sorting from the header sets aria-sort, reorders rows and is written to the URL", async ({ page }) => {
  await page.goto(`${HARNESS}&large=1`);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const table = page.getByRole("table", { name: "All applicants" });
  const stageHeader = table.getByRole("columnheader", { name: "Stage" });
  if (await stageHeader.isVisible()) {
    await expect(stageHeader).toHaveAttribute("aria-sort", "none");
    await stageHeader.getByRole("button").click();
    await expect(stageHeader).toHaveAttribute("aria-sort", "ascending");
    expect(new URL(page.url()).searchParams.get("sort")).toBe("stage");
    await expect(table.locator("tbody tr").first()).toContainText("Application in");
    await stageHeader.getByRole("button").click();
    await expect(stageHeader).toHaveAttribute("aria-sort", "descending");
    expect(new URL(page.url()).searchParams.get("sort")).toBe("-stage");
    await expect(table.locator("tbody tr").first()).toContainText("Up for a vote");
  }
  await page.getByRole("combobox", { name: "Sort", exact: true }).selectOption("OLDEST");
  expect(new URL(page.url()).searchParams.get("sort")).toBe("OLDEST");
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Sort", exact: true })).toHaveValue("OLDEST");
});

test("the header checkbox selects the page's eligible rows and feeds the bulk bar", async ({ page }) => {
  await page.goto(`${HARNESS}&large=1`);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("checkbox", { name: /Select all \d+ selectable rows on this page/ }).check();
  await expect(page.getByText("28 selected")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Select all \d+ selectable rows on this page/ })).toBeChecked();
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.getByText("28 selected")).toHaveCount(0);
});

test("Ctrl+K opens the command menu; arrows and Enter pick a result; Esc returns focus", async ({ page, isMobile }) => {
  test.skip(isMobile, "Shortcuts are a keyboard feature");
  await page.goto(HARNESS);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  const trigger = page.getByRole("button", { name: /Search or jump to/ });
  await trigger.focus();
  await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Command menu" });
  await expect(menu).toBeVisible();
  const input = menu.getByRole("combobox");
  await expect(input).toBeFocused();
  await input.fill("final");
  const options = menu.getByRole("option");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute("aria-activedescendant", (await options.first().getAttribute("id"))!);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  // "/" opens it only when not typing in a field.
  await page.getByRole("searchbox", { name: "Search applicants" }).focus();
  await page.keyboard.type("/");
  await expect(menu).toBeHidden();
  await page.getByRole("searchbox", { name: "Search applicants" }).fill("");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("/");
  await expect(menu).toBeVisible();
  await menu.getByRole("combobox").fill("review");
  await expect(menu.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  // The harness has no session, so the destination redirects to sign-in; leaving the page proves the pick navigated.
  await expect(page).not.toHaveURL(/pipeline-navigation/);
});

test("saved roster views restore filters and sort for the same viewer", async ({ page }) => {
  await page.goto(HARNESS);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("SUBMITTED");
  await page.getByRole("combobox", { name: "Resume", exact: true }).selectOption("MISSING");
  await page.getByRole("combobox", { name: "Sort", exact: true }).selectOption("NEWEST");
  await page.getByRole("searchbox").fill("synthetic search text");
  await page.getByText("Saved views", { exact: true }).click();
  await page.getByRole("textbox", { name: "View name", exact: true }).fill("Missing submitted résumés");
  await page.getByRole("button", { name: "Save current view" }).click();
  await expect(page.getByRole("status").filter({ hasText: "View saved." })).toBeVisible();

  await page.goto(`${HARNESS}&alternateViewer=1`);
  await page.getByText("Saved views", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Saved view", exact: true })).toHaveText("No saved views");

  await page.goto(`${HARNESS}&query=Final`);
  await page.getByText("Saved views", { exact: true }).click();
  const view = page.getByRole("combobox", { name: "Saved view", exact: true });
  await view.selectOption("Missing submitted résumés");
  await page.getByRole("button", { name: "Apply view" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(page).toHaveURL(/[?&]filter=SUBMITTED/);
  await expect(page).toHaveURL(/[?&]resume=MISSING/);
  await expect(page).toHaveURL(/[?&]sort=NEWEST/);
  const table = page.getByRole("table", { name: "All applicants" });
  await expect(table.getByText("Submitted Example")).toBeVisible();
  await expect(table.getByText("Final Example")).toHaveCount(0);

  await page.getByRole("button", { name: "Remove view" }).click();
  await page.getByRole("dialog", { name: "Remove saved view?" }).getByRole("button", { name: "Remove view" }).click();
  await expect(view).toHaveText("No saved views");
  await expect(view).toBeFocused();
  await expect(table.getByText("Submitted Example")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Resume", exact: true })).toHaveValue("MISSING");
});
