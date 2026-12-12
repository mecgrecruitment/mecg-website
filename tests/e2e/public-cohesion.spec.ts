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
    // Team and Join end on the rush closer; Work on its client closer.
    if (route === "team" || route === "join") await expect(page.getByRole("heading", { name: "See you at rush.", exact: true })).toBeAttached();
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

test("photo covers span the screen and keep the introduction below the group", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const route of ["home", "join", "team", "work"]) {
    await page.goto(`/${route}`);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const copy = await page.locator(".rush-reel-title, .rush-hero-copy").boundingBox();
      const photo = await page.locator(".rush-reel-stage, .rush-hero > img").boundingBox();
      if (!copy || !photo) throw new Error(`Missing introduction on /${route}`);
      expect(Math.abs(photo.x)).toBeLessThan(1);
      expect(Math.abs(photo.width - width)).toBeLessThan(1);
      // The portraits on narrow screens extend to the lower third. On
      // desktop the bottom of the photo fades behind the headline.
      const clearHeight = width <= 900 ? 0.85 : 0.55;
      expect(copy.y, `${route} at ${width}px`).toBeGreaterThan(photo.y + photo.height * clearHeight);
      if (route === "home") {
        const controls = await page.getByRole("group", { name: "Club photos" }).boundingBox();
        if (!controls) throw new Error("Missing photo navigation");
        expect(controls.y + controls.height).toBeLessThan(copy.y);
        expect(controls.x).toBeGreaterThanOrEqual(0);
      }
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
  const year = await story.locator(".story-odometer").boundingBox();
  if (!header || !year) throw new Error("Missing header or pinned year");
  expect(year.y).toBeGreaterThan(header.y + header.height);
});

test("rush calendar links stay visible with their event when focused", async ({ page }) => {
  await page.goto("/join");
  const dates = page.locator("#rush-dates");
  const rows = dates.locator(".rush-event");
  if (!await rows.count()) {
    await expect(dates.locator(".rush-empty")).toBeVisible();
    return;
  }
  for (const row of await rows.all()) {
    const title = await row.getByRole("heading").innerText();
    const link = row.getByRole("link", { name: `Add ${title} to calendar` });
    await link.focus();
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
    await expect(row.getByRole("heading")).toBeInViewport();
    await expect(link).toHaveCSS("opacity", "1");
    await expect(link).toHaveAttribute("href", /^\/api\/events\/[^/]+\/ics$/);
  }
});

test("rush calendar dates jump to their events below the fixed header", async ({ page }) => {
  await page.goto("/join");
  const dates = page.locator("#rush-dates");
  if (!await dates.locator(".rush-event").count()) {
    await expect(dates.locator(".rush-calendar")).toHaveCount(0);
    return;
  }
  const links = dates.getByRole("navigation", { name: "Jump to a rush event" }).getByRole("link");
  await expect(links.first()).toBeVisible();
  for (const link of [links.last(), links.first()]) {
    const target = await link.getAttribute("href");
    if (!target?.startsWith("#event-")) throw new Error("Missing event target");
    const event = page.locator(target);
    expect(await link.getAttribute("aria-label")).toContain(await event.getByRole("heading").innerText());
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(event).toBeFocused();
    await expect(event.getByRole("heading")).toBeInViewport();
    await expect.poll(() => event.evaluate(row => row.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
  }
});

test("rush photo moves independently of the schedule and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/join");
  const head = page.locator(".rush-dates-head");
  const image = head.locator(".rush-dates-scene img");
  const pan = async (top: number) => {
    await head.evaluate((element, y) => {
      window.scrollBy({ top: element.getBoundingClientRect().top - y, behavior: "instant" });
    }, top);
    return image.evaluate(async photo => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return photo.getBoundingClientRect().top - photo.parentElement!.getBoundingClientRect().top;
    });
  };
  if (await page.evaluate(() => CSS.supports("animation-timeline: view()"))) {
    const start = await pan(520);
    const end = await pan(100);
    expect(end - start).toBeGreaterThan(24);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(image).toHaveCSS("animation-name", "none");
  expect(await pan(520)).toBeCloseTo(await pan(100), 1);
});

test("switching to reduced motion stops in-flight member counts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/home");
  const count = page.locator('.story-phase[data-for="3"] [data-count-to]').first();
  await count.scrollIntoViewIfNeeded();
  await expect(count).toHaveAttribute("data-seen", "");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".story")).not.toHaveAttribute("data-arrive", "");
  await expect(count).toHaveText("80+");
  // A queued animation frame must not overwrite the final count.
  await count.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(count).toHaveText("80+", { timeout: 100 });
});

test("rush calendar follows the timeline in both scroll directions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/join");
  const dates = page.locator(".rush-calendar a");
  if (!await dates.count()) {
    await expect(page.locator(".rush-empty")).toBeVisible();
    return;
  }
  for (const date of [dates.last(), dates.first()]) {
    const id = await date.getAttribute("href");
    if (!id) throw new Error("Calendar day has no event");
    const stamp = page.locator(id).locator(".rush-event-date");
    await stamp.evaluate(node => {
      const rect = node.getBoundingClientRect();
      window.scrollBy({ top: rect.top + rect.height / 2 - innerHeight * 0.55, behavior: "instant" });
    });
    await expect(date).toHaveAttribute("data-reached", "");
    await expect(page.locator(".rush-month a[data-reached]")).toHaveCount(1);
  }
});

test("FAQ answers expand and close by keyboard", async ({ page }) => {
  await page.goto("/work");
  const question = page.locator(".rush-faq summary").first();
  const answer = page.locator(".rush-faq details").first().locator("p");
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(answer).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(answer).toBeHidden();
  await expect(question).toBeFocused();
});
