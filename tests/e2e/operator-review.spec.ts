import { expect, test } from "@playwright/test";
import { commandOk } from "./command-mock";

test("an unconfirmed segment send retries the reviewed message with the same key", async ({ page }) => {
  const calls: { key: string | undefined; body: unknown }[] = [];
  await page.route("**/api/admin/messages", (route) => {
    calls.push({ key: route.request().headers()["idempotency-key"], body: route.request().postDataJSON() });
    return calls.length === 1 ? route.abort("failed") : route.fulfill({ json: { queued: 1 } });
  });
  await page.goto("/apply/test-harness/operator-writes?view=compose");
  await page.locator("[data-application-harness-ready]").waitFor({ state: "attached" });
  const compose = page.locator("main form");
  await page.getByRole("checkbox", { name: "Application in · 1" }).press("Space");
  await page.getByRole("textbox", { name: "Subject" }).fill("Synthetic subject");
  await page.getByRole("textbox", { name: "Message" }).fill("Synthetic message");
  await page.getByRole("button", { name: "Review message" }).click();
  await page.getByRole("button", { name: "Send 1 message", exact: true }).click();
  await expect(compose.getByRole("alert")).toContainText("The send could not be confirmed");
  await expect(page.getByRole("button", { name: "Back to edit" })).toBeDisabled();
  await page.getByRole("button", { name: "Retry original send" }).click();
  await expect(page.getByText("Queued 1 message.", { exact: false })).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[0].key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(calls[1]).toEqual(calls[0]);
});

test("a 500-outcome review filters the view, preserves the full cohort and restores keyboard focus", async ({ page }) => {
  const outcomes = ["OFFER", "WAITLIST", "REJECT", "PROCEDURAL_REVIEW"];
  const items = Array.from({ length: 500 }, (_, index) => ({ decisionId: `decision-${index}`, applicationId: `app-${index}`, outcome: outcomes[index % 4], reasonCode: index % 3 === 0 ? "EVIDENCE_NOT_READY" : null }));
  const applicantLabels = Object.fromEntries(items.map((item, index) => [item.applicationId, `Applicant ${index.toString(16).toUpperCase().padStart(6, "0")}`]));
  const requests: { key: string | undefined; body: { cycleId: string; items: unknown } }[] = [];
  // The review comes from the preflight (the same function the command checks); the release is the kernel command.
  await page.route("**/api/admin/decisions", (route) => route.fulfill({ json: {
    items, applicantLabels, eligible: 333, blocked: 167, awaitingApproval: 2,
    blockers: [{ code: "EVIDENCE_NOT_READY", message: "server wording", count: 167 }],
  } }));
  await page.route("**/api/cmd/decision.release_batch", (route) => {
    requests.push({ key: route.request().headers()["idempotency-key"], body: route.request().postDataJSON() });
    return route.fulfill({ json: { ok: true, commandId: "c", result: { released: 333, skipped: 167, items } } });
  });
  await page.goto("/apply/test-harness/release?large=1");
  const trigger = page.getByRole("button", { name: "Review 500 locked outcomes", exact: true });
  await trigger.focus(); await page.keyboard.press("Enter");
  const review = page.getByRole("region", { name: "Confirm release cohort", exact: true });
  await expect(review).toBeFocused();
  await page.getByRole("searchbox", { name: "Applicant code" }).fill("Applicant 00000A");
  await expect(page.getByText("Showing 1 of 500 reviewed outcomes.", { exact: false })).toBeVisible();
  await page.getByLabel("Release eligibility", { exact: true }).selectOption("BLOCKED");
  await expect(page.getByText("No outcomes match these filters.", { exact: false })).toBeVisible();
  await page.getByRole("searchbox", { name: "Applicant code" }).fill("");
  await page.getByLabel("Outcome", { exact: true }).selectOption("OFFER");
  await expect(page.getByRole("region", { name: "Filtered reviewed outcomes", exact: true }).getByRole("listitem")).toHaveCount(42);
  await expect(page.getByRole("button", { name: "Release 333 eligible outcomes", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(0);
  await page.keyboard.press("Enter");
  await expect(review).toBeFocused();
  // The preflight result is on screen before anything is confirmed: counts and why outcomes are blocked.
  await expect(review.getByRole("heading", { name: "Why some outcomes are blocked" })).toBeVisible();
  await expect(review).toContainText("167 ·");
  await expect(review).toContainText("2 more outcomes are still waiting for a second approval");
  await expect(page.getByRole("searchbox", { name: "Applicant code" })).toHaveValue("");
  await page.getByLabel("Release eligibility", { exact: true }).selectOption("BLOCKED");
  await page.getByRole("button", { name: "Release 333 eligible outcomes", exact: true }).click();
  const result = page.getByRole("region", { name: "Batch release result", exact: true });
  await expect(result).toBeFocused();
  expect(requests).toHaveLength(1);
  expect(requests[0].key).toMatch(/^[0-9a-f-]{36}$/);
  expect(requests[0].body).toEqual({ cycleId: "synthetic-release-cycle", items: items.map(({ decisionId, outcome, reasonCode }) => ({ decisionId, outcome, reasonCode })) });
  await expect(result).toContainText("333 released · 167 skipped");
  await expect(result).toContainText("If a required round is already closed");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("advancement cancellation returns keyboard focus and confirmation focuses its receipt", async ({ page }) => {
  let writes = 0;
  await page.route("**/api/cmd/application.advance_speed_dating", (route) => { writes += 1; return route.fulfill(commandOk({ id: { roundId: "synthetic-speed", selectedApplications: 1, newAssignments: 2, notificationsEnqueued: 1 } })); });
  await page.goto("/apply/test-harness/pipeline");
  await page.getByRole("button", { name: "Select eligible shown", exact: true }).click();
  const trigger = page.getByRole("button", { name: "Review advancement", exact: true });
  await trigger.focus(); await page.keyboard.press("Enter");
  const review = page.getByRole("region", { name: "Review advancement to Speed Dating" });
  await expect(review).toBeFocused();
  await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Enter"); await expect(trigger).toBeFocused();
  expect(writes).toBe(0);
  await page.keyboard.press("Enter"); await expect(review).toBeFocused();
  await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Confirm 1 applicants to Speed Dating", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Advanced 1 applicant, created 2 assignments" })).toBeFocused();
  expect(writes).toBe(1);
});

for (const outcome of ["malformed", "lost", "stalled"] as const) {
  test(`${outcome} advancement receipt removes stale confirmation and reports uncertainty`, async ({ page }) => {
    if (outcome === "stalled") await page.clock.install();
    let finish = () => {};
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    let writes = 0;
    await page.route("**/api/cmd/application.advance_speed_dating", async (route) => {
      writes += 1;
      if (outcome === "stalled") await gate;
      if (outcome === "malformed") await route.fulfill(commandOk({}));
      else await route.abort("connectionreset").catch(() => {});
    });
    await page.goto("/apply/test-harness/pipeline");
    await page.getByRole("button", { name: "Select eligible shown", exact: true }).click();
    await page.getByRole("button", { name: "Review advancement", exact: true }).click();
    await page.getByRole("button", { name: "Confirm 1 applicants to Speed Dating", exact: true }).click();
    await expect.poll(() => writes).toBe(1);
    if (outcome === "stalled") await page.clock.fastForward(15_001);
    await expect(page.getByRole("alert").filter({ hasText: "Advancement could not be confirmed" })).toBeFocused();
    await expect(page.getByRole("region", { name: "Review advancement to Speed Dating" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Review advancement", exact: true })).toBeDisabled();
    await expect(page.getByText(/Advanced 1 applicant, created/)).toHaveCount(0);
    finish();
  });
}

test("roster stage moves use only the supplied catalogue", async ({ page }) => {
  const requests: unknown[] = [];
  await page.route("**/api/cmd/application.set_status", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill(commandOk());
  });
  await page.goto("/apply/test-harness/pipeline?view=PIPELINE&manual=catalogue");
  const status = page.getByRole("combobox", { name: "Application status" });
  await expect(status.locator("option")).toHaveCount(1);
  await expect(status).toHaveValue("ELIGIBLE");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByText("Application status updated.")).toBeVisible();
  expect(requests).toEqual([{ cycleId: "synthetic-pipeline-cycle", applicationId: "synthetic-applicant", status: "ELIGIBLE" }]);

  await page.goto("/apply/test-harness/pipeline?view=PIPELINE&manual=unavailable");
  await expect(page.getByText("Stage moves are unavailable. Reload to try again.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Synthetic Applicant" })).toBeVisible();
  await expect(status).toHaveCount(0);
});
