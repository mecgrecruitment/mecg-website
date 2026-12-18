import { expect, test } from "@playwright/test";

// A release answer that never arrives is not guessed at. The reviewed confirmation stays, the
// notice says it could not be confirmed, and pressing release again sends the same
// Idempotency-Key: if the first attempt committed, the stored result comes back and nothing is
// released or mailed twice; if it did not, it runs once.
for (const outcome of ["lost", "stalled"] as const) {
  test(`${outcome} release acknowledgement keeps the review and retries with the same key`, async ({ page }) => {
    if (outcome === "stalled") await page.clock.install();
    let finish = () => {};
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const requests: { key: string | undefined; items: unknown }[] = [];
    const item = { decisionId: "synthetic-decision", applicationId: "synthetic-app", outcome: "OFFER", reasonCode: null };
    await page.route("**/api/admin/decisions", (route) => route.fulfill({ json: { items: [item], applicantLabels: { "synthetic-app": "Applicant ABC123" }, eligible: 1, blocked: 0, awaitingApproval: 0, blockers: [] } }));
    await page.route("**/api/cmd/decision.release_batch", async (route) => {
      requests.push({ key: route.request().headers()["idempotency-key"], items: route.request().postDataJSON().items });
      if (requests.length === 1) {
        // The write commits, then the acknowledgement is lost.
        if (outcome === "stalled") await gate;
        await route.abort("connectionreset").catch(() => {});
        return;
      }
      await route.fulfill({ json: { ok: true, commandId: "c", result: { released: 1, skipped: 0, items: [item] } } });
    });
    await page.goto("/apply/test-harness/release");
    await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
    await page.getByRole("button", { name: "Review 1 locked outcome", exact: true }).click();
    await page.getByRole("button", { name: "Release 1 eligible outcome", exact: true }).click();
    await expect.poll(() => requests.length).toBe(1);
    if (outcome === "stalled") await page.clock.fastForward(15_001);
    await expect(page.getByRole("status").filter({ hasText: "couldn’t confirm that it went through" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Confirm release cohort" })).toBeVisible();
    await page.getByRole("button", { name: "Release 1 eligible outcome", exact: true }).click();
    const result = page.getByRole("region", { name: "Batch release result", exact: true });
    await expect(result).toContainText("1 released · 0 skipped");
    expect(requests).toHaveLength(2);
    expect(requests[1].key).toBe(requests[0].key);
    expect(requests[1].items).toEqual(requests[0].items);
    finish();
  });
}

test("a cohort that changed since review is refused with a fresh review required", async ({ page }) => {
  const item = { decisionId: "synthetic-decision", applicationId: "synthetic-app", outcome: "OFFER", reasonCode: null };
  await page.route("**/api/admin/decisions", (route) => route.fulfill({ json: { items: [item], applicantLabels: { "synthetic-app": "Applicant ABC123" }, eligible: 1, blocked: 0, awaitingApproval: 0, blockers: [] } }));
  await page.route("**/api/cmd/decision.release_batch", (route) => route.fulfill({ status: 409, json: { error: "changed", code: "VERSION_CONFLICT", snapshot: { items: [] } } }));
  await page.goto("/apply/test-harness/release");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("button", { name: "Review 1 locked outcome", exact: true }).click();
  await page.getByRole("button", { name: "Release 1 eligible outcome", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The cohort, outcomes, or readiness changed" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Confirm release cohort" })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Release 1 eligible outcome", exact: true })).not.toBeVisible();
});

test("a release that skipped applicants says which and why", async ({ page }) => {
  const items = [
    { decisionId: "d1", applicationId: "a1", outcome: "OFFER", reasonCode: null },
    { decisionId: "d2", applicationId: "a2", outcome: "REJECT", reasonCode: "RELEASE_FAILED" },
  ];
  await page.route("**/api/admin/decisions", (route) => route.fulfill({ json: { items: items.map((i) => ({ ...i, reasonCode: null })), applicantLabels: { a1: "Applicant AAAAAA", a2: "Applicant BBBBBB" }, eligible: 2, blocked: 0, awaitingApproval: 0, blockers: [] } }));
  await page.route("**/api/cmd/decision.release_batch", (route) => route.fulfill({ json: { ok: true, commandId: "c", result: { released: 1, skipped: 1, items } } }));
  await page.goto("/apply/test-harness/release");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await page.getByRole("button", { name: "Review 1 locked outcome", exact: true }).click();
  await page.getByRole("button", { name: "Release 2 eligible outcomes", exact: true }).click();
  const result = page.getByRole("region", { name: "Batch release result", exact: true });
  await expect(result).toContainText("1 released · 1 skipped");
  await expect(result).toContainText("Applicant BBBBBB");
  await expect(result).toContainText("This outcome was not released.");
});
