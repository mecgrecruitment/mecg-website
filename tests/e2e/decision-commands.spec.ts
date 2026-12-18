import { expect, test, type Page, type Route } from "@playwright/test";

// The decision, approval, release and offer controls call POST /api/cmd/<name> with one
// Idempotency-Key per user action. These tests fake the route and check the request, the key
// and what the screen says about 200, 409, 422, a lost answer and a receipt for something else.

type Seen = { key: string | undefined; body: unknown };
async function fake(page: Page, name: string, answer: (n: number, route: Route) => Promise<void> | void) {
  const seen: Seen[] = [];
  await page.route(`**/api/cmd/${name}`, async (route) => {
    seen.push({ key: route.request().headers()["idempotency-key"], body: route.request().postDataJSON() });
    await answer(seen.length, route);
  });
  return seen;
}
const ok = (result: unknown) => ({ json: { ok: true, commandId: "c", result } });
const open = async (page: Page) => {
  await page.goto("/apply/test-harness/decision-commands");
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
};
const dialog = (page: Page) => page.getByRole("dialog");

test.describe("release", () => {
  const release = { decisionId: "synthetic-decision", released: true, queued: true };

  test("confirming sends decision.release with a fresh key and says the mail is queued", async ({ page }) => {
    const seen = await fake(page, "decision.release", (_n, route) => route.fulfill(ok(release)));
    await open(page);
    await page.getByRole("button", { name: "Release outcome", exact: true }).click();
    await expect(dialog(page).getByRole("heading", { name: "Release this outcome to the applicant?" })).toBeVisible();
    expect(seen).toHaveLength(0);
    await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Outcome released to the applicant. Notification is queued." })).toBeVisible();
    expect(seen).toHaveLength(1);
    expect(seen[0].body).toEqual({ decisionId: "synthetic-decision" });
    expect(seen[0].key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    await expect(page.getByRole("button", { name: "Release outcome", exact: true })).toBeDisabled();
  });

  for (const failure of ["lost", "server-error"] as const) {
    test(`${failure}: the dialog stays open, says it could not confirm, and the retry carries the same key`, async ({ page }) => {
      const seen = await fake(page, "decision.release", (n, route) => {
        if (n > 1) return route.fulfill(ok(release));
        return failure === "lost" ? route.abort("connectionreset").then(() => {}, () => {}) : route.fulfill({ status: 503, json: { error: "down" } });
      });
      await open(page);
      await page.getByRole("button", { name: "Release outcome", exact: true }).click();
      await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
      await expect(dialog(page).getByRole("alert")).toContainText("couldn’t confirm that it went through");
      await expect(dialog(page).getByRole("button", { name: "Release to applicant", exact: true })).toBeEnabled();
      await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Outcome released to the applicant." })).toBeVisible();
      expect(seen).toHaveLength(2);
      expect(seen[1].key).toBe(seen[0].key);
    });
  }

  test("a release that already happened is a conflict, not a second send", async ({ page }) => {
    await fake(page, "decision.release", (_n, route) => route.fulfill({ status: 409, json: { error: "changed", code: "VERSION_CONFLICT", snapshot: { decisionId: "synthetic-decision", status: "RELEASED", outcome: "OFFER", approvals: 2 } } }));
    await open(page);
    await page.getByRole("button", { name: "Release outcome", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
    // The dialog closes on a conflict; the result area says where the outcome stands.
    await expect(page.getByRole("status").filter({ hasText: "already released. Nothing was sent again." })).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });

  test("a blocked release names the rule", async ({ page }) => {
    await fake(page, "decision.release", (_n, route) => route.fulfill({ status: 422, json: { error: "The applicant withdrew.", code: "RULE_VIOLATION", detail: { code: "APPLICATION_WITHDRAWN", blockers: [{ code: "APPLICATION_WITHDRAWN", message: "The applicant withdrew." }] } } }));
    await open(page);
    await page.getByRole("button", { name: "Release outcome", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("The applicant withdrew.");
    await expect(dialog(page).getByRole("button", { name: "Release to applicant", exact: true })).toBeEnabled();
  });

  for (const [label, result] of [
    ["a success without a receipt", {}],
    ["a receipt for another decision", { ...release, decisionId: "different-decision" }],
  ] as const) {
    test(`${label} cannot confirm this release and locks the button`, async ({ page }) => {
      await fake(page, "decision.release", (_n, route) => route.fulfill(ok(result)));
      await open(page);
      await page.getByRole("button", { name: "Release outcome", exact: true }).click();
      await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "could not be confirmed" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Release outcome", exact: true })).toBeDisabled();
    });
  }

  test("a known rejection keeps the choice available", async ({ page }) => {
    await fake(page, "decision.release", (_n, route) => route.fulfill({ status: 403, json: { error: "Forbidden" } }));
    await open(page);
    await page.getByRole("button", { name: "Release outcome", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Release to applicant", exact: true }).click();
    await expect(dialog(page).getByRole("alert")).toHaveText("Forbidden");
  });
});

test.describe("approve", () => {
  test("approving sends the status the person saw and says when it locked", async ({ page }) => {
    const seen = await fake(page, "decision.approve", (_n, route) => route.fulfill(ok({ decisionId: "synthetic-decision", status: "LOCKED", approvals: 2, locked: true })));
    await open(page);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Approval recorded. The outcome is locked and ready to release." })).toBeVisible();
    expect(seen[0].body).toEqual({ decisionId: "synthetic-decision", expectedStatus: "APPROVED" });
    expect(seen[0].key).toBeTruthy();
  });

  test("a stale screen is told where the recommendation stands now", async ({ page }) => {
    await fake(page, "decision.approve", (_n, route) => route.fulfill({ status: 409, json: { error: "changed", snapshot: { status: "LOCKED", outcome: "OFFER", approvals: 2 } } }));
    await open(page);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Approve", exact: true }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("It is now ready to send (Offer a spot), with 2 of 2 approvals.");
  });

  test("the proposer is told they already count as an approval", async ({ page }) => {
    await fake(page, "decision.approve", (_n, route) => route.fulfill({ status: 422, json: { error: "You recorded this outcome, which counts as your approval. One other panel member has to approve it.", detail: { code: "PROPOSER_CANNOT_APPROVE", blockers: [{ code: "PROPOSER_CANNOT_APPROVE", message: "You recorded this outcome, which counts as your approval. One other panel member has to approve it." }] } } }));
    await open(page);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Approve", exact: true }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("counts as your approval");
  });
});

test.describe("record", () => {
  test("recommending sends the applicant, outcome and reason, and nothing about a cycle", async ({ page }) => {
    const seen = await fake(page, "decision.record", (_n, route) => route.fulfill(ok({ decisionId: "d", status: "APPROVED", approvals: 1 })));
    await open(page);
    const form = page.getByRole("region", { name: "Record" });
    await form.getByLabel("Decision outcome").selectOption("WAITLIST");
    await form.getByLabel("Evidence-based reason").fill("  Clear evidence in both rounds  ");
    await form.getByRole("button", { name: "Recommend", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Decision recommendation created." })).toBeVisible();
    expect(seen[0].body).toEqual({ applicationId: "synthetic-app", outcome: "WAITLIST", reason: "  Clear evidence in both rounds  " });
  });

  test("a blocked recommendation lists what to fix", async ({ page }) => {
    await fake(page, "decision.record", (_n, route) => route.fulfill({ status: 422, json: { error: "Every weighted round needs two locked evaluations.", detail: { code: "EVIDENCE_NOT_READY", blockers: [{ code: "EVIDENCE_NOT_READY", message: "Every weighted round needs two locked evaluations." }] } } }));
    await open(page);
    const form = page.getByRole("region", { name: "Record" });
    await form.getByLabel("Evidence-based reason").fill("Reason");
    await form.getByRole("button", { name: "Recommend", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText("needs two locked evaluations");
  });

  test("a second recommendation for the same applicant is a conflict", async ({ page }) => {
    await fake(page, "decision.record", (_n, route) => route.fulfill({ status: 409, json: { error: "x", snapshot: { decisionId: "d", status: "APPROVED", outcome: "OFFER", approvals: 1 } } }));
    await open(page);
    const form = page.getByRole("region", { name: "Record" });
    await form.getByLabel("Evidence-based reason").fill("Reason");
    await form.getByRole("button", { name: "Recommend", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText("with 1 of 2 approvals");
  });
});

test.describe("offer", () => {
  const choose = async (page: Page, name: string, confirm: string) => {
    const offer = page.getByRole("region", { name: "Offer" });
    await offer.getByRole("button", { name, exact: true }).click();
    await offer.getByRole("button", { name: confirm, exact: true }).click();
    return offer;
  };

  test("accepting sends offer.respond once with the response the applicant saw", async ({ page }) => {
    const seen = await fake(page, "offer.respond", (_n, route) => route.fulfill(ok({ applicationId: "synthetic-offer", response: "ACCEPTED", onboardingItemsCreated: 5 })));
    await open(page);
    const offer = await choose(page, "Accept offer", "Confirm acceptance");
    await expect(offer.getByText("You’re in.")).toBeVisible();
    expect(seen).toHaveLength(1);
    expect(seen[0].body).toEqual({ applicationId: "synthetic-offer", accept: true, expectedResponse: null });
  });

  test("a lost answer is retried with the same key", async ({ page }) => {
    const seen = await fake(page, "offer.respond", (n, route) => n === 1 ? route.abort("connectionreset").then(() => {}, () => {}) : route.fulfill(ok({ applicationId: "synthetic-offer", response: "ACCEPTED" })));
    await open(page);
    const offer = await choose(page, "Accept offer", "Confirm acceptance");
    await expect(offer.getByRole("alert")).toContainText("couldn’t confirm that it went through");
    await offer.getByRole("button", { name: "Confirm acceptance", exact: true }).click();
    await expect(offer.getByText("You’re in.")).toBeVisible();
    expect(seen[1].key).toBe(seen[0].key);
  });

  test("an offer already accepted elsewhere shows as accepted instead of an error", async ({ page }) => {
    await fake(page, "offer.respond", (_n, route) => route.fulfill({ status: 409, json: { error: "x", snapshot: { applicationId: "synthetic-offer", response: "ACCEPTED", expired: false } } }));
    await open(page);
    const offer = await choose(page, "Accept offer", "Confirm acceptance");
    await expect(offer.getByText("You’re in.")).toBeVisible();
  });

  test("an expired offer says so and records nothing", async ({ page }) => {
    await fake(page, "offer.respond", (_n, route) => route.fulfill({ status: 422, json: { error: "This offer has expired. Contact the club if you still want to respond.", detail: { code: "OFFER_EXPIRED" } } }));
    await open(page);
    const offer = await choose(page, "Decline", "Confirm decline");
    await expect(offer.getByRole("alert")).toContainText("This offer has expired.");
    await expect(offer.getByText("recorded your decision")).toHaveCount(0);
  });
});
