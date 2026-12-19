import { createClerkClient } from "@clerk/backend";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";

test("a new Clerk applicant can sign in and reach the staging draft API", async ({ page }) => {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey?.startsWith("sk_test_")) throw new Error("A Clerk development secret key is required");
  const clerk = createClerkClient({ secretKey });
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const email = `mecg.e2e+clerk_test_${suffix}@example.com`;

  try {
    const signedOut = await page.request.get("/api/apply/draft");
    expect(signedOut.status()).toBe(401);
    await setupClerkTestingToken({ page });
    await page.goto("/apply");
    await page.getByLabel("Full name").fill("MECG E2E Applicant");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Create a password").fill("MecgTesting!2026");
    await page.getByRole("button", { name: "Create applicant account" }).click();

    await expect(page.getByLabel("Verification code")).toBeVisible();
    await page.getByLabel("Verification code").fill("424242");
    await page.getByRole("button", { name: "Verify email" }).click();

    await expect(page).toHaveURL(/\/apply(?:[?#].*)?$/);
    await expect.poll(() => page.evaluate(() => window.Clerk?.session?.status)).toBe("active");

    // Use the real browser request so the server must accept the Clerk session,
    // map the applicant in the staging database, and complete the draft RPC.
    const draft = await page.evaluate(async () => {
      const response = await fetch("/api/apply/draft");
      return { status: response.status, body: await response.json() };
    });
    expect(draft).toEqual({ status: 200, body: { draft: null } });
  } finally {
    const users = await clerk.users.getUserList({ emailAddress: [email], limit: 10 });
    await Promise.all(users.data.map((user) => clerk.users.deleteUser(user.id)));
  }
});
