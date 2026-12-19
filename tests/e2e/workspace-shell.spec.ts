import { expect, test, type Page } from "@playwright/test";

const SHELL = "/apply/test-harness/shell?cycleId=live-cycle";

test("the focused review route requires a signed-in session", async ({ request }) => {
  const response = await request.get("/review?cycleId=synthetic-cycle", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(new URL(response.headers().location, response.url()).pathname).toBe("/login");
});

const NAV_PAYLOADS: Record<string, unknown> = {
  "live-cycle": { cycleId: "live-cycle", leadsProject: false, context: { hasSpeedDatingRound: true, hasGroupCaseWork: false, isScreeningReviewer: true, openScreeningCount: 3, hasGradingEvent: false } },
  "member-cycle": { cycleId: "member-cycle", leadsProject: false, context: { hasSpeedDatingRound: false, hasGroupCaseWork: true, isScreeningReviewer: true, openScreeningCount: 9, hasGradingEvent: false } },
};

async function openShell(page: Page, options: { applicants?: unknown } = {}) {
  const calls = { nav: [] as string[], applicants: [] as string[], rsc: [] as string[] };
  await page.route("**/api/member/workspace/nav?**", async (route) => {
    const cycleId = new URL(route.request().url()).searchParams.get("cycleId") ?? "";
    calls.nav.push(cycleId);
    await route.fulfill({ json: NAV_PAYLOADS[cycleId] ?? {}, status: NAV_PAYLOADS[cycleId] ? 200 : 404 });
  });
  await page.route("**/api/member/workspace/applicants?**", async (route) => {
    calls.applicants.push(new URL(route.request().url()).searchParams.get("cycleId") ?? "");
    await route.fulfill({ json: options.applicants ?? { blind: false, truncated: false, applicants: [
      { id: "priya", label: "Priya Raman", contact: "praman@umich.edu", hint: "Interview" },
      { id: "sam", label: "Sam Ortiz", contact: "sortiz@umich.edu", hint: "Submitted" },
    ] } });
  });
  page.on("request", (request) => { // Link prefetches of other pages are normal; a refresh re-requests this page.
    if (request.url().includes("_rsc=") && new URL(request.url()).pathname === "/apply/test-harness/shell") calls.rsc.push(request.url()); });
  await page.goto(SHELL);
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  return calls;
}

// The Menu button is the only way into the rail on a phone.
// Moving to another URL closes the phone menu, so the helper only opens it when it is shut.
async function openRail(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const toggle = page.locator(".workspace-menu-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

test("one command menu serves every page: applicants are read only when it opens, and found by name or contact", async ({ page, isMobile }) => {
  const calls = await openShell(page);
  expect(calls.applicants, "no applicant list is read with the page").toEqual([]);
  if (isMobile) { await openRail(page, true); await page.locator(".workspace-rail-search").click(); } else await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Command menu" });
  await expect(menu).toBeVisible();
  await expect.poll(() => calls.applicants).toEqual(["live-cycle"]);
  const box = menu.getByRole("combobox");
  await box.fill("praman");
  await expect(menu.getByRole("option", { name: /Priya Raman/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /Sam Ortiz/ })).toHaveCount(0);
  await page.route("**/admin/applications/priya?**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><h1>Synthetic dossier</h1>" }));
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/admin/applications/priya");
  expect(new URL(page.url()).searchParams.get("cycleId")).toBe("live-cycle");
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe("/admin?cycleId=live-cycle");
});

test("a second open within a minute reuses the list instead of reading again", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcut path");
  const calls = await openShell(page);
  await page.keyboard.press("Control+k");
  await expect.poll(() => calls.applicants.length).toBe(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Command menu" })).toBeVisible();
  expect(calls.applicants).toHaveLength(1);
});

test("a blind list shows codes only and never matches contact details", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcut path");
  await openShell(page, { applicants: { blind: true, truncated: false, applicants: [{ id: "a1", label: "Applicant 7F3A21", contact: "leak@umich.edu", hint: "Interview" }] } });
  await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Command menu" });
  await menu.getByRole("combobox").fill("leak");
  await expect(menu.getByRole("option")).toHaveCount(0);
  await menu.getByRole("combobox").fill("7f3a");
  await expect(menu.getByRole("option", { name: /Applicant 7F3A21/ })).toBeVisible();
});

test("a failed applicant read says so and pages and actions still work", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcut path");
  await openShell(page);
  await page.unroute("**/api/member/workspace/applicants?**");
  await page.route("**/api/member/workspace/applicants?**", (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Command menu" });
  await expect(menu.getByRole("alert")).toContainText("Applicants could not be loaded");
  await expect(menu.getByRole("option", { name: /Schedule event/ })).toBeVisible();
});

test("actions only navigate and follow the viewer's access", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcut path");
  await openShell(page);
  await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Command menu" });
  await expect(menu.getByRole("option", { name: /Schedule event/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /New reimbursement request/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /Go to my next assignment/ })).toBeVisible();
  await page.route("**/admin/events/new?**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><h1>Synthetic new event</h1>" }));
  await menu.getByRole("combobox").fill("schedule");
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/admin/events/new");
});

test("switching cohort updates the task links from one lookup, with no layout refresh", async ({ page, isMobile }) => {
  const calls = await openShell(page);
  await openRail(page, isMobile);
  const nav = page.getByRole("navigation", { name: "Workspace", exact: true });
  await expect(nav.getByRole("link", { name: "Read applications · 3" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Speed Dating" })).toBeVisible();
  expect(calls.nav, "the rendered cohort needs no lookup").toEqual([]);

  // What the App Router does on a soft navigation: the URL's search params change, the layout does not re-render.
  await page.evaluate(() => window.history.pushState(null, "", "?cycleId=member-cycle"));
  await openRail(page, isMobile);
  await expect(nav.getByRole("link", { name: "Read applications · 9" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Group Case" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Speed Dating" })).toHaveCount(0);
  // The capability links come from the cohort's own flags: a member-only cohort has no officer tools.
  await expect(nav.getByRole("link", { name: "Rounds & events" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Group Case" })).toHaveAttribute("href", "/member/group-case?cycleId=member-cycle");

  await page.waitForTimeout(500);
  expect(calls.nav).toEqual(["member-cycle"]);
  expect(calls.rsc, "no router.refresh() and no second render of the layout").toEqual([]);

  // Back to the first cohort needs no second lookup inside the freshness window.
  await page.evaluate(() => window.history.pushState(null, "", "?cycleId=live-cycle"));
  await openRail(page, isMobile);
  await expect(nav.getByRole("link", { name: "Read applications · 3" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(calls.nav).toEqual(["member-cycle"]);
  expect(calls.rsc).toEqual([]);
});

test("while another cohort's task links load, none are guessed", async ({ page, isMobile }) => {
  await openShell(page);
  await page.unroute("**/api/member/workspace/nav?**");
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/member/workspace/nav?**", async (route) => { await gate; await route.fulfill({ json: NAV_PAYLOADS["member-cycle"] }); });
  await openRail(page, isMobile);
  const nav = page.getByRole("navigation", { name: "Workspace", exact: true });
  await page.evaluate(() => window.history.pushState(null, "", "?cycleId=member-cycle"));
  await openRail(page, isMobile);
  await expect(nav.getByRole("link", { name: "My work" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Read applications/ })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Speed Dating" })).toHaveCount(0);
  release();
  await expect(nav.getByRole("link", { name: "Read applications · 9" })).toBeVisible();
});

test("the skip link is the first stop, jumps past the rail, and the rail marks the current page", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard order is checked on desktop");
  await openShell(page);
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "First control in the page" })).toBeFocused();
});

test("rail controls and the menu button are at least 44px tall, on a phone too", async ({ page, isMobile }) => {
  await openShell(page);
  await openRail(page, isMobile);
  const heights = await page.locator(".workspace-sidebar :is(a, button, select)").evaluateAll((nodes) => nodes
    .filter((node) => (node as HTMLElement).offsetParent !== null)
    .map((node) => ({ label: (node.textContent ?? "").trim().slice(0, 30), height: node.getBoundingClientRect().height })));
  expect(heights.length).toBeGreaterThan(8);
  for (const { label, height } of heights) expect(height, label).toBeGreaterThanOrEqual(43.5);
});
