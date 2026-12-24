import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`client details have a direct keyboard path and return focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/work");
    const tiles = page.getByRole("button", { name: /^View information about / });
    const count = await tiles.count();
    for (const index of [0, Math.floor(count / 2), count - 1]) {
      const tile = tiles.nth(index);
      await tile.focus();
      await page.keyboard.press("Enter");
      const details = page.locator("#selected-client-profile");
      await expect(details).toBeFocused();
      await expect(tile).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Tab");
      const close = page.getByRole("button", { name: "Close organization details" });
      await expect(close).toBeFocused();
      if (index === 0) await page.keyboard.press("Escape");
      else await close.click();
      await expect(details).toHaveCount(0);
      await expect(tile).toBeFocused();
    }
  });
}

test("Join presents member contributions and preparation without employer outcomes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/join");
  for (const title of ["Come prepared", "Question your first answer", "Own part of the work"]) {
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
  }
  // Employer outcomes live at the bottom of Our Team, not on Join.
  await expect(page.locator(".member-placements")).toHaveCount(0);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Join MECG", exact: true })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  // The criteria sit with the rounds they score, after the four steps.
  const criteria = page.getByRole("heading", { name: "What We Look For", exact: true });
  await criteria.scrollIntoViewIfNeeded();
  await expect(criteria).toBeVisible();
  const lastStep = await page.getByRole("heading", { name: "Interviews", exact: true }).boundingBox();
  const criteriaBox = await criteria.boundingBox();
  expect(lastStep && criteriaBox && criteriaBox.y > lastStep.y).toBe(true);
});

test("Our Team ends with where members go next, just before the closer", async ({ page }) => {
  await page.goto("/team");
  await expect(page.getByRole("heading", { name: "Where members go next", exact: true })).toBeAttached();
  expect(await page.locator("#founders-title").evaluate(founders => {
    const outcomes = document.querySelector(".member-placements");
    const closer = document.querySelector("#closer-title");
    return Boolean(outcomes && closer
      && (founders.compareDocumentPosition(outcomes) & Node.DOCUMENT_POSITION_FOLLOWING)
      && (outcomes.compareDocumentPosition(closer) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBe(true);
});

test("student and client pages keep one contextual ending and a complete footer directory", async ({ page }) => {
  for (const route of ["work", "team", "join", "contact"]) {
    await page.goto(`/${route}`);
    await expect(page.locator(".identity-footer-invitation")).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "Client Services" })).toBeAttached();
    // Each page ends on its own line: Join on the rush closer, Team on the board, Work on its client closer.
    if (route === "join") await expect(page.getByRole("heading", { name: "See you at rush.", exact: true })).toBeAttached();
    if (route === "team") await expect(page.getByRole("heading", { name: "Talk to the board.", exact: true })).toBeAttached();
    if (route === "work") await expect(page.getByRole("heading", { name: "Have a decision coming up?", exact: true })).toBeAttached();
  }
});

test("resting inquiry fields have a visible boundary on their actual fill", async ({ page }) => {
  await page.goto("/contact");
  for (const name of ["Name", "Email", "Subject", "Message"]) {
    const ratio = await page.getByLabel(name, { exact: true }).evaluate(element => {
      const style = getComputedStyle(element);
      const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (channels: number[]) => channels.map(channel => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const edge = luminance(parse(style.borderColor));
      const fill = luminance(parse(style.backgroundColor));
      return (Math.max(edge, fill) + 0.05) / (Math.min(edge, fill) + 0.05);
    });
    expect(ratio, `${name} field boundary contrast`).toBeGreaterThanOrEqual(3);
  }
});

// Desktop grid placement must not reorder the phone follow-up information.
test("contact explains the next step before secondary contact details", async ({ page }) => {
  await page.goto("/contact");
  const next = await page.getByRole("heading", { name: "What happens next", exact: true }).boundingBox();
  const social = await page.getByRole("heading", { name: "Follow MECG", exact: true }).boundingBox();
  expect(next && social).toBeTruthy();
  if (next && social) expect(next.y + next.height).toBeLessThan(social.y);
  if ((page.viewportSize()?.width ?? 1440) < 768) {
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    const name = await page.getByLabel("Name", { exact: true }).boundingBox();
    expect(title && name).toBeTruthy();
    const panel = page.locator(".contact-form-panel");
    const box = await panel.boundingBox();
    const inset = await panel.evaluate(element => {
      const style = getComputedStyle(element);
      return parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    });
    expect(box).toBeTruthy();
    if (title && name && box) {
      expect(Math.abs(box.x - title.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(name.x - box.x - inset)).toBeLessThanOrEqual(1);
    }
  }
});

test("the pinned year clears the fixed header on a short laptop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 768 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/home");
  await page.evaluate(() => document.fonts.ready);
  const story = page.locator(".story[data-armed]");
  await story.evaluate(element => window.scrollTo({
    top: element.getBoundingClientRect().top + window.scrollY + 140,
    behavior: "instant",
  }));
  const header = await page.getByRole("banner").boundingBox();
  const count = await story.locator(".story-odometer").boundingBox();
  if (!header || !count) throw new Error("Missing header or pinned year");
  expect(count.y).toBeGreaterThan(header.y + header.height);
});

test("the pinned member count always settles on a published figure", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/home");
  const story = page.locator(".story[data-armed]");
  const shown = story.locator(".story-tally [data-tally=\"members\"] [data-count-to]");
  for (const [share, figure] of [[0.1, "2"], [0.3, "50"], [0.5, "70"], [0.7, "80+"], [0.9, "80+"], [0.36, "50"], [0, "2"]] as const) {
    await story.evaluate((element, p) => {
      const box = element.getBoundingClientRect();
      window.scrollTo({ top: box.top + window.scrollY + p * (box.height - window.innerHeight), behavior: "instant" });
    }, share);
    await expect(shown).toHaveText(figure, { timeout: 2500 });
  }
});
