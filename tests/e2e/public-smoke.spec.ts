import { expect, test } from "@playwright/test";

test("the public entry point serves a usable home page directly", async ({ page }) => {
  const externalFontRequests: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font" && !new URL(request.url()).hostname.match(/^(127\.0\.0\.1|localhost)$/)) {
      externalFontRequests.push(request.url());
    }
  });

  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  expect(response?.request().redirectedFrom()).toBeNull();
  expect(await response?.text()).toMatch(/<header\b[^>]*\bdata-overlay="true"/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://mecgmichigan.com/home");
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to MECG." })).toBeVisible();
  const header = page.getByRole("banner");
  await expect(header).toHaveAttribute("data-overlay", "true");
  await expect(header.getByRole("link", { name: "MECG home" })).toBeVisible();
  // Students get the rush action up top; clients keep their path in the footer.
  await expect(page.getByRole("contentinfo").getByRole("link", { name: /discuss a project/i })).toBeAttached();
  await expect(page.getByRole("heading", { level: 2, name: "How MECG started" })).toBeAttached();
  await expect(page.getByRole("heading", { level: 2, name: /A semester on one client/ })).toBeAttached();
  // The member count is published in the story; the visible digits count up, the accessible value is final.
  await expect(page.locator(".story-stats").getByText("80+", { exact: true }).first()).toBeAttached();
  expect(externalFontRequests).toEqual([]);
});

test("public navigation reaches the contact workflow", async ({ page }) => {
  await page.goto("/home");

  await page.getByRole("contentinfo").getByRole("link", { name: "Contact Us", exact: true }).click();

  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole("heading", { level: 1, name: "Discuss a project." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send project inquiry" })).toBeVisible();
  await page.route("**/api/contact", (route) => route.fulfill({ json: { ok: true } }));
  await page.getByLabel("Name", { exact: true }).fill("Synthetic Client");
  await page.getByLabel("Email", { exact: true }).fill("client@example.invalid");
  await page.getByLabel("Project subject").fill("Synthetic project");
  await page.getByLabel("Project details").fill("Synthetic scenario for form routing.");
  const projectRequest = page.waitForRequest((request) => request.url().endsWith("/api/contact"));
  await page.getByRole("button", { name: "Send project inquiry" }).click();
  expect((await projectRequest).postDataJSON().topic).toBe("project");
  await expect(page.getByRole("status").filter({ hasText: "Inquiry sent." })).toBeVisible();
  await page.getByRole("link", { name: "General question" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contact the board." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send message" })).toBeVisible();
});

test("responses keep the expected browser security boundaries", async ({ request }) => {
  const response = await request.get("/home");

  expect(response.ok()).toBeTruthy();
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
  expect(response.headers()["content-security-policy"]).toContain("font-src 'self'");
  expect(response.headers()["content-security-policy"]).not.toContain("upgrade-insecure-requests");
});

test("public API routes reach their handlers instead of throwing in the proxy", async ({ request }) => {
  // Not a stricter assertion because CI points NEXT_PUBLIC_SUPABASE_URL at
  // https://ci.invalid, so the RPC fails and the handler correctly answers 503.
  // The regression guarded here is the 500 thrown before any handler logic ran,
  // from createClient's auth() call throwing "Clerk can't detect usage of
  // clerkMiddleware()".
  //
  // This job runs with Clerk unconfigured, so what it proves is that the
  // unconfigured path reaches the handler. Whether the configured proxy routes
  // the same request to clerkMiddleware is asserted in src/proxy.test.ts,
  // which can mock it; there is no reachable Clerk instance here to assert it
  // against.
  const ics = await request.get("/api/events/00000000-0000-0000-0000-000000000000/ics");
  expect(ics.status()).not.toBe(500);

  // Body validation runs before Supabase is touched, so this one is exact.
  const interest = await request.post("/api/interest", { data: {} });
  expect(interest.status()).toBe(400);
});

test("unknown routes use the MECG recovery page", async ({ page }) => {
  const response = await page.goto("/this-route-does-not-exist");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "This page does not exist." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to public site", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Account access" })).toBeVisible();
});
