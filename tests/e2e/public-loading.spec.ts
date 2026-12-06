import { expect, test } from "@playwright/test";

test("home shows its heading and rush action while the first photo loads", async ({ page }) => {
  const laterPhotos: string[] = [];
  page.on("request", request => {
    const source = new URL(request.url()).searchParams.get("url");
    if (source && /office-visit-mckinsey|chicago-river/.test(source)) laterPhotos.push(source);
  });
  let finishHero: () => void = () => {};
  const heroResponse = new Promise<void>(resolve => { finishHero = resolve; });
  await page.route("**/_next/image?**", async route => {
    if (new URL(route.request().url()).searchParams.get("url")?.endsWith("/chicago-trek-bean.jpg")) {
      await heroResponse;
    }
    await route.continue();
  });

  try {
    await page.goto("/home", { waitUntil: "domcontentloaded" });
    const reel = page.getByRole("region", { name: "Welcome to MECG." });
    await expect(reel.getByRole("heading")).toBeInViewport();
    await expect(reel.getByRole("link", { name: /How Rush Works|Apply Now/ })).toBeInViewport();
    await expect(reel.locator(".rush-reel-title")).toHaveCSS("opacity", "1");
    await expect(reel.locator("img")).toHaveCount(1);
    expect(laterPhotos).toEqual([]);
  } finally {
    finishHero();
  }

  await expect.poll(() => new Set(laterPhotos).size).toBe(2);
  await page.getByRole("button", { name: "Next photo" }).click();
  await expect(page.locator(".rush-caption")).toContainText("McKinsey");
});

test("the public account link opens sign-in in a new document", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/home");
  await page.evaluate(() => { document.documentElement.dataset.publicAuthDocument = "public"; });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("link", { name: "Member Log In" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-public-auth-document");
});
