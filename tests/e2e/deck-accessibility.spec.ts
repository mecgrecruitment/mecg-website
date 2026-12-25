import { expect, test, type Page } from "@playwright/test";

function roomTally(applicationId: string, revealed: boolean) {
  return { applicationId, yes: revealed ? 2 : 0, no: 0, unsure: 0, total: 2, quorum: 2, outcome: revealed ? "OFFER" : "BLIND" };
}

async function openDeck(page: Page, earlyImageFailure = false, sampleTally = roomTally, options: { observer?: boolean; final?: boolean } = {}) {
  const writes: unknown[] = [];
  let releaseScripts = () => {};
  const scripts = new Promise<void>((resolve) => { releaseScripts = resolve; });
  const imageFailed = earlyImageFailure ? page.waitForEvent("requestfailed", (request) => request.url().endsWith("/headshot")) : null;
  if (earlyImageFailure) {
    await page.route("**/_next/static/**/*.js", async (route) => { await scripts; await route.continue(); });
    await page.route("**/headshot", (route) => route.abort());
  }
  const sealed = new Set<string>();
  const revealed = new Set<string>();
  function currentTally(id: string) {
    const row = sampleTally(id, revealed.has(id));
    return sealed.has(id) && !revealed.has(id) ? { ...row, outcome: "SEALED" } : row;
  }
  await page.route("**/api/admin/hash/live?cycleId=synthetic-deck-cycle", (route) => route.fulfill({
    json: { stage: options.final ? "FINAL" : "GROUP_CASE", presentingId: null, tally: [0, 1].map((index) => {
      const id = `synthetic-deck-${index}`;
      return currentTally(id);
    }) },
  }));
  await page.route("**/api/admin/rush", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "SEAL_HASH_BALLOT") {
      writes.push(body);
      sealed.add(body.applicationId);
      return route.fulfill({ json: { tally: currentTally(body.applicationId) } });
    }
    if (body.action === "REVEAL_HASH_BALLOT") {
      expect(sealed.has(body.applicationId)).toBe(true);
      writes.push(body);
      revealed.add(body.applicationId);
      return route.fulfill({ json: { tally: currentTally(body.applicationId) } });
    }
    if (body.action === "APPLY_STAGE_HASH") writes.push(body);
    return route.fulfill({ json: { id: "IN_PROCESS" } });
  });
  const params = new URLSearchParams();
  if (options.final) params.set("final", "1");
  if (options.observer) params.set("observer", "1");
  await page.goto("/apply/test-harness/deck" + (params.size ? "?" + params : ""), { waitUntil: "commit" });
  if (imageFailed) { await imageFailed; releaseScripts(); }
  await expect(page.locator('[data-application-harness-ready="true"]')).toBeAttached();
  await expect(page.getByRole("button", { name: "Seal ballot" })).toBeEnabled();
  return writes;
}

async function sealAndReveal(page: Page) {
  await page.getByRole("button", { name: "Seal ballot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ballot sealed" })).toBeVisible();
  await expect(page.locator(".room-distribution, .room-counts, .room-result-share, .room-confetti")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal result", exact: true }).click();
}

const firstActions = ["SEAL_HASH_BALLOT", "REVEAL_HASH_BALLOT"].map((action) => ({
  action, cycleId: "synthetic-deck-cycle", applicationId: "synthetic-deck-0", stage: "GROUP_CASE",
}));

test("keyboard controls seal, reveal, and record independently", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const writes = await openDeck(page);
  const seal = page.getByRole("button", { name: "Seal ballot", exact: true });
  const reveal = page.getByRole("button", { name: "Reveal result", exact: true });
  const record = page.getByRole("button", { name: "Record result", exact: true });
  const advance = page.getByRole("button", { name: "Next unresolved applicant", exact: true });

  await expect(record).toHaveCount(0);
  await expect(page.getByText("100% Yes · 60% required")).toHaveCount(0);
  await seal.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ballot sealed" })).toBeFocused();
  await expect(page.locator(".room-distribution, .room-counts, .room-result-share")).toHaveCount(0);
  await expect(record).toHaveCount(0);
  await reveal.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Interview", exact: true })).toBeFocused();
  await expect(page.getByText("100% Yes · 60% required")).toBeVisible();
  expect(writes).toEqual(firstActions);
  await record.focus();
  await page.keyboard.press("Enter");
  await expect(advance).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ada Example", exact: true })).toBeFocused();

  await seal.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ballot sealed" })).toBeFocused();
  await expect(page.locator(".room-distribution, .room-counts, .room-result-share")).toHaveCount(0);
  await expect(record).toHaveCount(0);
  await reveal.focus();
  await page.keyboard.press("Enter");
  await record.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ada Example", exact: true })).toBeFocused();
  await expect(page.getByText("Applied results are shown for every applicant in this view.", { exact: false })).toBeVisible();
  await expect(advance).toHaveCount(0);
  expect(writes).toHaveLength(6);
});

test("projector view keeps the live ballot while hiding the room controls", { tag: "@phone" }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const writes = await openDeck(page, false, (id, sealed) => ({
    ...roomTally(id, sealed), quorum: 18, total: 22,
    yes: sealed ? 14 : 0, no: sealed ? 5 : 0, unsure: sealed ? 3 : 0,
  }));
  const projector = page.getByRole("button", { name: "Projector view" });
  const search = page.getByRole("searchbox", { name: "Jump to a name" });
  await projector.focus();
  await page.keyboard.press("Enter");
  const back = page.getByRole("button", { name: "Back to room" });
  await expect(back).toBeFocused();
  await expect(search).toBeHidden();
  await expect(page.getByRole("region", { name: "Evidence" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
  expect(writes).toEqual([]);

  await sealAndReveal(page);
  await expect(page.getByRole("heading", { name: "Interview", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Record result" })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("projector-result.png"), animations: "disabled", style: "nextjs-portal{display:none!important}" });
  await page.keyboard.press("Escape");
  await expect(projector).toBeFocused();
  await expect(search).toBeVisible();
  await expect(page.getByRole("button", { name: "Record result" })).toBeEnabled();
  expect(writes).toEqual(firstActions);
});

test("the facilitator opens one applicant’s ballot without opening the next", async ({ page }) => {
  const opened = new Set<string>();
  const writes: unknown[] = [];
  await page.route("**/api/admin/hash/live?cycleId=synthetic-deck-cycle", (route) => route.fulfill({
    json: { stage: "GROUP_CASE", presentingId: null, tally: [0, 1].map((index) => {
      const id = `synthetic-deck-${index}`;
      return { ...roomTally(id, false), total: 0, outcome: opened.has(id) ? "BLIND" : "WAITING" };
    }) },
  }));
  await page.route("**/api/admin/rush", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    opened.add(body.applicationId);
    return route.fulfill({ status: 201, json: { id: true } });
  });
  await page.goto("/apply/test-harness/deck");
  const open = page.getByRole("button", { name: "Open voting", exact: true });
  await expect(page.getByRole("heading", { name: "Voting is closed" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Seal ballot" })).toHaveCount(0);
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Blind voting open" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeFocused();
  expect(writes).toEqual([{ action: "OPEN_HASH_BALLOT", cycleId: "synthetic-deck-cycle", applicationId: "synthetic-deck-0", stage: "GROUP_CASE" }]);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Ada Example" })).toBeFocused();
  await expect(open).toBeVisible();
  expect(writes).toHaveLength(1);
});

test("jumping focuses applicant context while keeping deliberate arrow navigation available", async ({ page }) => {
  const writes = await openDeck(page);
  const search = page.getByRole("searchbox", { name: "Jump to a name" });
  await search.fill("Ada");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Ada Example", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("heading", { name: "Zoe Example", exact: true })).toBeFocused();
  expect(writes).toEqual([]);
});

test("only a tab presenting to members moves the phones", { tag: "@phone" }, async ({ page }) => {
  await openDeck(page);
  const presented: string[] = [];
  await page.route("**/api/admin/rush", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "SET_HASH_PRESENTING") presented.push(body.applicationId);
    return route.fulfill({ json: { id: true } });
  });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.waitForTimeout(600);
  expect(presented).toEqual([]);
  const present = page.getByRole("button", { name: "Present to members", exact: true });
  const shown = page.locator("#deck-present-help");
  await expect(present).toHaveAttribute("aria-pressed", "false");
  await present.click();
  await expect(present).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => presented).toEqual(["synthetic-deck-1"]);
  await expect(shown).toContainText("Ada Example");
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect.poll(() => presented).toEqual(["synthetic-deck-1", "synthetic-deck-0"]);
  await expect(shown).toContainText("Zoe Example");
  await present.click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ada Example", exact: true })).toBeVisible();
  await expect(shown).toContainText("Zoe Example");
});

test("arrow keys keep paging after a deck button is clicked", async ({ page }) => {
  await openDeck(page);
  const next = page.getByRole("button", { name: "Next", exact: true });
  await next.click();
  await expect(page.getByRole("heading", { name: "Ada Example", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("heading", { name: "Zoe Example", exact: true })).toBeVisible();
});

test("native sorting and revisit Enter never apply a result or advance the card", async ({ page }) => {
  const writes = await openDeck(page);
  for (const name of ["A to Z", "By score", "Revisit (U)"]) {
    await page.getByRole("button", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
  }
  expect(writes).toEqual([]);
  await expect(page.getByRole("button", { name: "Seal ballot" })).toBeEnabled();
});

test("headshot failure before hydration shows initials after handlers attach", async ({ page }) => {
  await openDeck(page, true);
  await expect(page.getByText("ZE", { exact: true })).toBeVisible();
  await expect(page.locator("img[src$='/headshot']")).toHaveCount(0);
});

test("Exit Enter activates only the link", async ({ page }) => {
  const writes = await openDeck(page);
  await page.getByRole("link", { name: "Exit", exact: true }).focus();
  await page.keyboard.press("Enter");
  // This unauthenticated local harness correctly reaches the sign-in boundary.
  await expect(page).toHaveURL(/\/login$/);
  expect(writes).toEqual([]);
});

test("reduced motion disables deck animations and explicit reveal skips decorative delay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const writes = await openDeck(page);
  const animated = await page.locator(".deck-root, .deck-root *").evaluateAll((elements) => elements.filter((element) => getComputedStyle(element).animationName !== "none").length);
  expect(animated).toBe(0);
  await page.clock.install();
  await sealAndReveal(page);
  // The clock remains frozen: an old 1200ms drumroll could not complete.
  await expect(page.getByRole("button", { name: "Record result" })).toBeVisible();
  expect(writes).toEqual(firstActions);
  await expect(page.locator(".deck-ballot-reveal")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".room-confetti")).toHaveCount(0);
});

test("presenter can turn motion off for a shared display and keep it off after reload", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const writes = await openDeck(page);
  const motion = page.getByRole("button", { name: "Presentation motion", exact: true });
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await motion.focus();
  await page.keyboard.press("Enter");
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(motion).toBeFocused();
  await expect(page.getByText("Off for this browser tab. Results appear without motion.")).toBeVisible();
  expect(writes).toEqual([]);
  await page.reload();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  const animated = await page.locator(".deck-root, .deck-root *").evaluateAll((elements) => elements.filter((element) => getComputedStyle(element).animationName !== "none" || getComputedStyle(element).transitionDuration !== "0s").length);
  expect(animated).toBe(0);
  await page.clock.install();
  await sealAndReveal(page);
  await expect(page.getByRole("button", { name: "Record result" })).toBeVisible();
  expect(writes).toEqual(firstActions);
  await expect(page.locator(".deck-ballot-reveal")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".room-confetti")).toHaveCount(0);
});

test("device reduction overrides an enabled presentation preference, including live changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDeck(page);
  const motion = page.getByRole("button", { name: "Presentation motion", exact: true });
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await motion.click();
  await motion.click();
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(motion).toBeDisabled();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Off — your device requests reduced motion.")).toBeVisible();
  await page.reload();
  await expect(motion).toBeDisabled();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(motion).toBeEnabled();
  await expect(motion).toHaveAttribute("aria-pressed", "true");
});

test("motion control works when browser-tab storage is unavailable", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("Unavailable", "SecurityError"); } }));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDeck(page);
  const motion = page.getByRole("button", { name: "Presentation motion", exact: true });
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await motion.click();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".deck-root")).toHaveAttribute("data-motion", "off");
});

test("rejected result application announces recovery, holds this card, and supports a keyboard retry", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDeck(page);
  await sealAndReveal(page);
  let attempts = 0;
  await page.route("**/api/admin/rush", (route) => {
    if (route.request().postDataJSON().action !== "APPLY_STAGE_HASH") return route.fallback();
    attempts += 1;
    return attempts === 1 ? route.fulfill({ status: 409, json: { error: "Not enough votes yet." } }) : route.fulfill({ json: { id: "IN_PROCESS" } });
  });
  const record = page.getByRole("button", { name: "Record result" });
  await record.focus();
  await page.keyboard.press("Enter");
  const error = page.locator("#deck-apply-error");
  await expect(error).toHaveAttribute("role", "alert");
  await expect(error).toContainText("Not enough votes yet.");
  await expect(error).toBeFocused();
  await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next unresolved applicant" })).toHaveCount(0);
  expect(attempts).toBe(1);
  await page.getByRole("button", { name: "Try again" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Next unresolved applicant" })).toBeVisible();
  expect(attempts).toBe(2);
  await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
});

for (const outcome of ["lost", "malformed", "stalled-body"] as const) {
  test(`unknown ${outcome} apply outcome is announced without stamping, advancing, or blind repetition`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openDeck(page);
    await sealAndReveal(page);
    let attempts = 0;
    await page.route("**/api/admin/rush", async (route) => {
      if (route.request().postDataJSON().action !== "APPLY_STAGE_HASH") return route.fallback();
      attempts += 1;
      if (outcome === "lost") return route.abort("failed");
      if (outcome === "malformed") return route.fulfill({ json: { id: "ADVANCED" } });
      return route.fulfill({ json: { id: "IN_PROCESS" } });
    });
    // Resolve fetch headers while leaving JSON consumption pending. The full
    // operation deadline must release the UI even after headers arrived.
    if (outcome === "stalled-body") await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        const response = await original(...args);
        if (typeof args[1]?.body === "string" && JSON.parse(args[1].body).action === "APPLY_STAGE_HASH") response.json = () => new Promise<never>(() => {});
        return response;
      };
    });
    await page.clock.install();
    const record = page.getByRole("button", { name: "Record result" });
    await record.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => attempts).toBe(1);
    if (outcome === "stalled-body") await page.clock.runFor(15_001);
    const error = page.locator("#deck-apply-error");
    await expect(error).toContainText("Reload to check whether the result was recorded.");
    await expect(error).toBeFocused();
    await expect(record).toBeDisabled();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next unresolved applicant" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
    await page.getByRole("button", { name: "Reload room" }).focus();
    await expect(page.getByRole("button", { name: "Reload room" })).toBeFocused();
    await page.clock.runFor(1_000);
    expect(attempts).toBe(1);
  });
}

test("seal survives reload, reveal can be replayed locally or skipped without another write", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const writes = await openDeck(page);
  await page.getByRole("button", { name: "Seal ballot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ballot sealed" })).toBeVisible();
  await page.reload();
  const reveal = page.getByRole("button", { name: "Reveal result", exact: true });
  await expect(reveal).toBeEnabled();
  await expect(page.locator(".deck-root")).toHaveAttribute("data-motion", "on");
  await expect(page.locator(".room-result-share, .room-distribution, .room-reveal-origin, .room-confetti")).toHaveCount(0);
  expect(writes).toEqual(firstActions.slice(0, 1));
  await reveal.click();
  const skip = page.getByRole("button", { name: "Skip animation" });
  await expect(skip).toBeVisible();
  await expect(page.locator(".deck-ballot-reveal")).toHaveCSS("animation-name", "unfold-tally");
  await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
  await skip.click();
  await expect(page.locator(".room-confetti")).toHaveCount(0);
  const replay = page.getByRole("button", { name: "Replay reveal" });
  await replay.click();
  await expect(skip).toBeVisible();
  await expect(page.locator(".room-confetti")).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(skip).toHaveCount(0);
  await expect(page.locator(".room-confetti")).toHaveCount(0);
  await expect(replay).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record result" })).toBeVisible();
  await expect(page.getByText("100% Yes · 60% required")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(replay).toBeVisible();
  await expect(page.locator(".room-reveal-origin")).toHaveCount(0);
  expect(writes).toEqual(firstActions);
});

for (const width of [320, 1280]) {
  test(`the reveal throws foil only after the seal lifts at ${width}px`, { tag: "@phone" }, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 900 : 720 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const writes = await openDeck(page);
    await page.getByRole("button", { name: "Projector view" }).click();
    await page.addStyleTag({ content: '.room-vote[data-cue="reveal"] * { animation-play-state: paused !important }' });
    await sealAndReveal(page);
    const foil = page.locator("canvas.room-confetti");
    await expect(foil).toHaveAttribute("aria-hidden", "true");
    await expect(foil).toHaveCSS("pointer-events", "none");
    const painted = () => foil.evaluate((el: HTMLCanvasElement) => {
      const pixels = el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data;
      return pixels.some((byte, index) => index % 4 === 3 && byte > 0);
    });
    expect(await painted()).toBe(false);
    const animations = await page.locator(".room-vote").evaluateHandle((scene) =>
      scene.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation));
    await animations.evaluate((all) => { for (const a of all) a.currentTime = 560; });
    await expect.poll(painted).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await animations.evaluate((all) => { for (const a of all) a.currentTime = 1880; });
    await expect.poll(painted).toBe(false);
    await animations.evaluate((all) => { for (const a of all) a.finish(); });
    await expect(foil).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Record result" })).toBeVisible();
    await expect(page.locator(".room-result-share strong")).toHaveText("100%");
    await expect(page.locator(".room-verdict-label")).toHaveText("Advances to");
    expect(writes).toEqual(firstActions);
  });
}

for (const stage of ["FINAL", undefined]) {
  test(`a stray tally with a ${stage ? "different" : "missing"} stage cannot reveal a result`, async ({ page }) => {
    const writes = await openDeck(page);
    await page.route("**/api/admin/hash/live?cycleId=synthetic-deck-cycle", (route) => route.fulfill({
      json: { stage, tally: [roomTally("synthetic-deck-0", true)] },
    }));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Hash stage has changed");
    await expect(page.locator(".deck-ballot-reveal, .room-actions")).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}

test("a premature split on seal or a mismatched reveal cannot play or record", async ({ page }) => {
  await openDeck(page);
  await page.route("**/api/admin/rush", (route) => route.fulfill({ json: { tally: roomTally("synthetic-deck-0", true) } }));
  await page.getByRole("button", { name: "Seal ballot", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("whether the ballot was sealed");
  await expect(page.locator(".room-result-share, .room-reveal-origin, .room-confetti")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
  await page.reload();
  await page.route("**/api/admin/rush", (route) => route.fulfill({ json: {
    tally: route.request().postDataJSON().action === "SEAL_HASH_BALLOT"
      ? { ...roomTally("synthetic-deck-0", false), outcome: "SEALED" }
      : roomTally("synthetic-deck-1", true),
  } }));
  await sealAndReveal(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("whether the result was revealed");
  await expect(page.locator(".room-result-share, .room-reveal-origin, .room-confetti")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
});

const privateUrl = "**/api/admin/hash/live/private?*";
const liveVotes = {
  cycleId: "synthetic-deck-cycle", applicationId: "synthetic-deck-0", stage: "GROUP_CASE",
  yes: 1, unsure: 1, no: 0, total: 2,
};

test("normal room users never mount or request a private tally", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/hash/live/private")) requests.push(request.url()); });
  await openDeck(page);
  await expect(page.getByRole("button", { name: "Private tally" })).toHaveCount(0);
  await expect(page.locator("dialog, .room-counts")).toHaveCount(0);
  await sealAndReveal(page);
  expect(requests).toEqual([]);
});

for (const width of [320, 1280]) {
  test(`private tally is opt in, stays off the projector and clears on seal at ${width}px`, { tag: "@phone" }, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 320 ? 880 : 760 });
    let reads = 0;
    await page.route(privateUrl, (route) => {
      const params = new URL(route.request().url()).searchParams;
      expect(Object.fromEntries(params)).toEqual({ cycleId: liveVotes.cycleId, applicationId: liveVotes.applicationId, stage: liveVotes.stage });
      reads++;
      return route.fulfill({ json: reads === 1 ? liveVotes : { ...liveVotes, yes: 2, unsure: 0 } });
    });
    const writes = await openDeck(page, false, roomTally, { observer: true });
    const show = page.getByRole("button", { name: "Private tally", exact: true });
    const dialog = page.getByRole("dialog", { name: "Private live tally" });
    await expect(show).toBeVisible();
    expect((await show.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(reads).toBe(0);
    await page.getByRole("button", { name: "Projector view" }).click();
    await expect(show).toHaveCount(0);
    await expect(page.locator("dialog, .room-counts")).toHaveCount(0);
    await page.getByRole("button", { name: "Back to room" }).click();
    expect(reads).toBe(0);
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
    await expect(dialog.locator(".room-counts dd")).toHaveText(["1", "1", "0"]);
    await expect(dialog.getByText(/Accepted|Rejected|Advances to/)).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Close private tally" })).toBeFocused();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("heading", { name: "Zoe Example" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`private-${width}.png`), style: "nextjs-portal { display: none !important; }", scale: "css" });
    await expect(dialog.locator(".room-counts dd")).toHaveText(["2", "0", "0"]);
    expect(writes).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog, .room-counts")).toHaveCount(0);
    await expect(show).toBeFocused();
    await show.click();
    await expect(dialog.locator(".room-counts")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await expect(page.locator("dialog, .room-counts")).toHaveCount(0);
    await show.click();
    await expect(dialog.locator(".room-counts")).toBeVisible();
    await page.route("**/api/admin/hash/live?cycleId=synthetic-deck-cycle", (route) => route.fulfill({
      json: { stage: "GROUP_CASE", tally: [{ ...roomTally(liveVotes.applicationId, false), outcome: "SEALED" }] },
    }));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText("Ballot sealed")).toBeVisible();
    await expect(page.locator("dialog, .room-counts, .room-private-trigger")).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}

test("a revoked or mismatched private read clears the previous counts", async ({ page }) => {
  let attempt = 0;
  await page.route(privateUrl, (route) => {
    attempt++;
    if (attempt === 1) return route.fulfill({ json: liveVotes });
    if (attempt === 2) return route.fulfill({ status: 403, json: { error: "secret", ...liveVotes } });
    return route.fulfill({ json: { ...liveVotes, applicationId: "wrong" } });
  });
  await openDeck(page, false, roomTally, { observer: true });
  const show = page.getByRole("button", { name: "Private tally", exact: true });
  await show.click();
  await expect(page.locator("dialog .room-counts")).toBeVisible();
  await expect(page.getByText(/Private tally unavailable/)).toBeVisible();
  await expect(page.locator(".room-counts")).toHaveCount(0);
  await page.getByRole("button", { name: "Close private tally" }).click();
  await show.click();
  await expect(page.getByText(/Private tally unavailable/)).toBeVisible();
  await expect(page.locator(".room-counts")).toHaveCount(0);
});

for (const passed of [true, false]) {
  for (const width of [320, 1280]) {
    const verdict = passed ? "Accepted" : "Rejected";
    test(`final vote shows ${verdict} with its own reveal at ${width}px`, { tag: "@phone" }, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: width === 320 ? 900 : 720 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const writes = await openDeck(page, false, (id, shown) => ({
        ...roomTally(id, shown), total: 22, quorum: 18, yes: shown ? passed ? 14 : 9 : 0, unsure: shown ? passed ? 3 : 4 : 0,
        no: shown ? passed ? 5 : 9 : 0, outcome: shown ? passed ? "OFFER" : "REJECT" : "BLIND",
      }), { final: true });
      await page.getByRole("button", { name: "Projector view" }).click();
      await expect(page.getByText(verdict, { exact: true })).toHaveCount(0);
      await expect(page.locator(".deck-root")).toHaveAttribute("data-motion", "on");
      const freeze = await page.addStyleTag({ content: '.room-vote[data-cue="reveal"] * { animation-play-state: paused !important }' });
      await sealAndReveal(page);
      await expect(page.locator(".deck-ballot-reveal")).toHaveCSS("animation-name", passed ? "unfold-tally" : "close-tally");
      await expect(page.locator(".room-confetti")).toHaveCount(passed ? 1 : 0);
      await expect(page.locator(".envelope-foil")).toHaveCount(passed ? 1 : 0);
      await expect(page.locator(".room-reveal .ballot-envelope")).toHaveAttribute("data-cue", passed ? "reveal" : "decline");
      await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
      await page.getByRole("button", { name: "Skip animation" }).click();
      await expect(page.getByRole("heading", { name: verdict, exact: true })).toBeFocused();
      await expect(page.locator(".room-result-share strong")).toHaveText(passed ? "63.6%" : "40.9%");
      await expect(page.locator(".room-outcome-stamp")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: testInfo.outputPath(`${verdict}-${width}.png`), style: "nextjs-portal { display: none !important; }", scale: "css" });
      await freeze.evaluate((node) => { node.parentNode?.removeChild(node); });
      await page.getByRole("button", { name: "Replay reveal" }).click();
      await expect(page.getByRole("button", { name: "Skip animation" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Record result" })).toBeVisible();
      await expect(page.locator(".room-reveal-origin, .room-confetti")).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("heading", { name: verdict, exact: true })).toBeVisible();
      await expect(page.locator(".room-reveal-origin, .room-confetti")).toHaveCount(0);
      expect(writes).toEqual(firstActions.map((action) => ({ ...action, stage: "FINAL" })));
    });
  }
}

test("a stage rejection under reduced motion is immediate and never celebrates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const writes = await openDeck(page, false, (id, shown) => shown
    ? { ...roomTally(id, true), yes: 0, no: 2, outcome: "REJECT" }
    : roomTally(id, false), { observer: true });
  await sealAndReveal(page);
  await expect(page.getByRole("heading", { name: "Rejected", exact: true })).toBeFocused();
  await expect(page.locator(".room-reveal-origin, .room-confetti, .room-private-trigger, .room-vote[data-cue]")).toHaveCount(0);
  await expect(page.locator(".room-result-share strong")).toHaveText("0%");
  await expect(page.locator(".room-verdict-label")).toHaveText("Stage vote");
  await expect(page.getByRole("button", { name: "Record result" })).toBeEnabled();
  expect(writes).toEqual(firstActions);
});
