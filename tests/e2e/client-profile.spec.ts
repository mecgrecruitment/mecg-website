import { expect, test } from "@playwright/test";

test("on a phone, the tapped logo grows and pushes the others aside", { tag: "@phone" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/work");
  const buttons = page.getByRole("button", { name: /^View information about / });
  const count = await buttons.count();
  expect(count).toBeGreaterThan(2);
  for (const index of [0, Math.floor(count / 2), count - 1]) {
    const button = buttons.nth(index);
    const name = (await button.getAttribute("aria-label"))!.replace("View information about ", "");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const detail = page.locator("#selected-client-profile");
    await expect(detail.getByRole("heading", { name, exact: true })).toBeVisible();
    // Read both boxes at once: the page scrolls the open tile into view shortly after the tap.
    const { tile, panel } = await button.evaluate(node => {
      const box = (element: Element) => { const { top, bottom } = element.getBoundingClientRect(); return { top, bottom }; };
      return { tile: box(node), panel: box(document.querySelector("#selected-client-profile")!) };
    });
    expect(panel.top).toBeLessThanOrEqual(tile.top + 1);
    expect(panel.bottom).toBeGreaterThanOrEqual(tile.bottom - 1);
    expect(await detail.locator(".client-profile-body").evaluate(node => node.scrollHeight <= node.clientHeight)).toBe(true);
    const covered = await page.locator('.client-tile:not([aria-pressed="true"])').evaluateAll((tiles, open) => tiles.filter(node => {
      const box = node.getBoundingClientRect();
      return box.left < open.right - 1 && box.right > open.left + 1 && box.top < open.bottom - 1 && box.bottom > open.top + 1;
    }).length, await detail.evaluate(node => { const { left, right, top, bottom } = node.getBoundingClientRect(); return { left, right, top, bottom }; }));
    expect(covered).toBe(0);
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("desktop organization controls expose the selected profile", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/work");
  const button = page.getByRole("button", { name: "View information about General Motors" });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#selected-client-profile").getByRole("heading", { name: "General Motors", exact: true })).toBeVisible();
});
