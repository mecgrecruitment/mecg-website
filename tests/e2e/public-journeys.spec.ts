import { expect, test } from "@playwright/test";
import { serveReelPhotos } from "./reel-photos";

for (const path of ["/home", "/work", "/team", "/join", "/contact"]) {
  test(`${path} has one public heading, indexable metadata, and fits the viewport`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://mecgmichigan.com${path}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("mobile menu closes on Escape and when focus leaves the header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 568 });
  await page.goto("/home");
  const trigger = page.getByRole("button", { name: "Menu", exact: true });
  await trigger.click();
  const menu = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: "Client Services", exact: true }).press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await menu.getByRole("link", { name: "Join MECG", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Previous photo" })).toBeFocused();
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await menu.getByRole("link", { name: "Client Services", exact: true }).click();
  await expect(page).toHaveURL(/\/work$/);
  await expect(menu).toHaveCount(0);
});

test("students can find preparation materials and evaluation criteria", async ({ page }) => {
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "Have your materials ready" })).toBeVisible();
  await expect(page.getByText("Communication", { exact: true })).toBeVisible();
  await page.getByText("How do I prepare?", { exact: true }).click();
  await page.getByRole("link", { name: "See our evaluation criteria" }).click();
  await expect(page).toHaveURL(/#what-we-look-for$/);
});

test("clients can inspect engagement terms and receive an inquiry confirmation", async ({ page }) => {
  await page.goto("/work");
  await page.getByText("What do clients contribute?", { exact: true }).click();
  await expect(page.getByText(/Clients contribute time, context, and access/)).toBeVisible();
  await page.getByRole("link", { name: "Discuss a project" }).and(page.locator(".rush-closer a")).click();
  await expect(page).toHaveURL(/\/contact#message$/);
  await expect(page.getByRole("heading", { name: "What happens next" })).toBeVisible();
  await page.route("**/api/contact", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.getByLabel("Name", { exact: true }).fill("Synthetic client");
  await page.getByLabel("Email", { exact: true }).fill("client@example.com");
  await page.getByLabel("Project subject", { exact: true }).fill("A semester project");
  await page.getByLabel("Project details", { exact: true }).fill("We would like to understand our customer research options.");
  await page.getByRole("button", { name: "Send project inquiry" }).click();
  await expect(page.getByRole("status")).toContainText("Inquiry sent.");
});

test("home opens on the club reel and a photo table visitors can move", async ({ page }) => {
  await serveReelPhotos(page);
  await page.goto("/home");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to MECG.");
  const caption = page.locator(".rush-caption");
  await expect(caption).toContainText("The Bean");
  const controls = page.getByRole("group", { name: "Club photos" });
  const next = controls.getByRole("button", { name: "Next photo" });
  const previous = controls.getByRole("button", { name: "Previous photo" });
  const initialScroll = await page.evaluate(() => window.scrollY);
  await next.click();
  await expect(caption).toContainText("McKinsey");
  await expect(page.getByRole("img", { name: "MECG members on an office visit at McKinsey & Company" })).toBeVisible();
  await previous.press("Enter");
  await expect(caption).toContainText("The Bean");
  await previous.click();
  await expect(caption).toContainText("On The River");
  await next.click();
  await expect(caption).toContainText("The Bean");
  expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
  await next.click();
  await expect(caption).toContainText("McKinsey");
  await page.getByRole("heading", { name: /A semester on one client/ }).scrollIntoViewIfNeeded();
  await expect(caption).toContainText("McKinsey");
  // Spare photos are dealt into random slots on each visit, so pick a print by position, not by photo.
  const print = page.locator(".rush-print").first();
  await print.scrollIntoViewIfNeeded();
  const before = await print.evaluate(element => getComputedStyle(element).getPropertyValue("--x"));
  await print.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => print.evaluate(element => getComputedStyle(element).getPropertyValue("--x"))).not.toBe(before);
  // Tidy straightens every print into rows even when nothing was moved, and pressing again scatters them.
  const tidy = page.getByRole("button", { name: "Tidy The Table", exact: true });
  await tidy.click();
  const scatter = page.getByRole("button", { name: "Scatter them again" });
  await expect(scatter).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.locator(".rush-print").evaluateAll(prints => prints.every(element => (element as HTMLElement).style.getPropertyValue("--r") === "0.0deg"))).toBe(true);
  await print.press("Enter");
  const gallery = page.getByRole("dialog");
  await expect(gallery).toBeVisible();
  const firstPhoto = await gallery.getByRole("heading").innerText();
  await gallery.getByRole("button", { name: "Next table photo" }).click();
  await expect(gallery.getByRole("heading")).not.toHaveText(firstPhoto);
  await page.keyboard.press("ArrowLeft");
  await expect(gallery.getByRole("heading")).toHaveText(firstPhoto);
  await page.keyboard.press("Escape");
  await expect(gallery).toBeHidden();
  await expect(print).toBeFocused();
  await scatter.click();
  await expect(tidy).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.locator(".rush-print").evaluateAll(prints => prints.some(element => (element as HTMLElement).style.getPropertyValue("--r") !== "0.0deg"))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("home reel controls clear the headline on a short phone", async ({ page }) => {
  await page.setViewportSize({ width: 450, height: 610 });
  await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
  await serveReelPhotos(page);
  await page.goto("/home");
  await page.evaluate(() => document.fonts.ready);

  const headline = page.getByRole("heading", { level: 1 });
  const controls = page.getByRole("group", { name: "Club photos" });
  const previous = controls.getByRole("button", { name: "Previous photo" });
  const next = controls.getByRole("button", { name: "Next photo" });
  const caption = controls.locator(".rush-caption");

  const boxes = await Promise.all([headline, previous, caption, next].map(locator => locator.boundingBox()));
  const [titleBox, previousBox, captionBox, nextBox] = boxes;
  if (!titleBox || !previousBox || !captionBox || !nextBox) throw new Error("The reel controls and headline must be visible");

  for (const box of [previousBox, captionBox, nextBox]) {
    expect(box.y + box.height).toBeLessThanOrEqual(titleBox.y);
  }
  expect(previousBox.x + previousBox.width).toBeLessThanOrEqual(captionBox.x);
  expect(captionBox.x + captionBox.width).toBeLessThanOrEqual(nextBox.x);

  await expect(page.locator(".rush-frame img")).toHaveCount(3);
  await next.press("Enter");
  await expect(caption).toContainText("McKinsey");
});

test("a chosen client question carries its area into the contact form", async ({ page }) => {
  await page.goto("/work");
  const question = page.getByRole("link", { name: /Who are our guests, and is our point-of-sale system good enough\?/ });
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/contact\?subject=Data%20Analytics%20project%20inquiry&question=Who%20are%20our%20guests%2C%20and%20is%20our%20point-of-sale%20system%20good%20enough%3F#message$/);
  await expect(page.getByLabel("Project subject", { exact: true })).toHaveValue("Data Analytics project inquiry");
  await expect(page.getByText("Who are our guests, and is our point-of-sale system good enough?", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Project details", { exact: true })).toHaveValue("");
  await page.getByLabel("Project subject", { exact: true }).fill("A more specific question");
  await expect(page.getByLabel("Project subject", { exact: true })).toHaveValue("A more specific question");
});

test("every client question fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/work");
  const links = page.locator("#questions a");
  expect(await links.count()).toBeGreaterThan(3);
  for (const link of await links.all()) {
    const box = await link.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
