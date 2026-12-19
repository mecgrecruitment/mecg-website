import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { mock } from "node:test";
import { chromium, expect } from "@playwright/test";
import { NextRequest } from "next/server";
import { localRehearsalUrl, result } from "./local-release-target.mjs";

const harness = "/apply/test-harness/release-cycle";
const reviewHarness = "/apply/test-harness/release-review";
const speedDatingRatingsPath = "/api/member/speed-dating/ratings";
const screeningPath = "/api/member/screening";
const hashLivePath = "/api/admin/hash/live";
const hashResultsPath = "/api/admin/hash-results";
const hashVotesPath = "/api/member/hash-votes";

// Exercise the real route handlers in this process using real Supabase clients.
// The browser only receives synthetic fixture data and route responses. Session
// substitution is scoped to this runner and never reaches the Next.js server.
export async function createLocalReleaseBrowser(value, service) {
  const origin = localRehearsalUrl(value).origin;
  const actor = new AsyncLocalStorage();
  const contextUser = () => {
    const user = actor.getStore();
    assert.ok(user, "The rehearsal request needs a synthetic actor");
    return user;
  };
  const stubs = [];
  const replace = (file, exports) => {
    stubs.push(mock.module(new URL(`../../src/${file}.ts`, import.meta.url).href, { exports }));
  };
  let browser;
  let routes;
  try {
    replace("lib/auth", { currentUser: async () => {
      const { appId, email, memberships = [] } = contextUser();
      return { id: appId, email, memberships };
    } });
    replace("lib/supabase/server", { createClient: async () => contextUser().client });
    replace("lib/supabase/admin", { createAdminClient: () => service });
    replace("lib/rate-limit", { checkRateLimitStatus: async () => "allowed", clientIp: () => "127.0.0.1" });
    replace("lib/kernel/drain-soon", { drainSoon: () => {} });
    routes = await Promise.all([
      import("../../src/app/api/apply/route.ts"), import("../../src/app/api/apply/draft/route.ts"),
      import("../../src/app/api/apply/status/route.ts"), import("../../src/app/api/cmd/[name]/route.ts"),
      import("../../src/app/api/member/evaluations/[assignmentId]/route.ts"),
      import("../../src/app/api/member/evaluations/[assignmentId]/draft/route.ts"),
      import("../../src/app/member/calibration/acknowledge/route.ts"),
      import("../../src/app/api/member/evaluations/[assignmentId]/documents/[documentId]/route.ts"),
      import("../../src/app/api/admin/hash/live/route.ts"),
      import("../../src/app/api/admin/hash-results/route.ts"),
      import("../../src/app/api/member/hash-votes/route.ts"),
      import("../../src/app/api/admin/cycle-records/route.ts"),
      import("../../src/app/api/member/screening/route.ts"),
      import("../../src/app/api/member/screening/draft/route.ts"),
      import("../../src/app/api/member/screening/[assignmentId]/resume/route.ts"),
      import("../../src/app/api/member/speed-dating/ratings/route.ts"),
    ]);
    browser = await chromium.launch();
  } catch (error) {
    for (const stub of stubs.reverse()) stub.restore();
    throw error;
  }
  const [apply, draft, status, command, evaluation, evaluationDraft, calibration, evaluationDocument, hashLive, hashResults, hashVotes, cycleRecords, screening, screeningDraft, screeningResume, speedDatingRatings] = routes;

  function dispatch(request) {
    const url = new URL(request.url);
    const method = request.method;
    if (url.pathname === hashLivePath && method === "GET") return hashLive.GET(request);
    if (url.pathname === hashResultsPath && method === "POST") return hashResults.POST(request);
    if (url.pathname === hashVotesPath && method === "POST") return hashVotes.POST(request);
    if (url.pathname === "/api/apply" && method === "POST") return apply.POST(request);
    if (url.pathname === "/api/apply/draft" && method === "POST") return draft.POST(request);
    if (url.pathname === "/api/apply/draft" && method === "GET") return draft.GET(request);
    if (url.pathname === "/api/apply/status" && method === "GET") return status.GET(request);
    if (url.pathname === "/member/calibration/acknowledge" && method === "POST") return calibration.POST(request);
    if (url.pathname === speedDatingRatingsPath && method === "POST") return speedDatingRatings.POST(request);
    if (url.pathname === screeningPath && method === "POST") return screening.POST(request);
    if (url.pathname === `${screeningPath}/draft` && method === "GET") return screeningDraft.GET(request);
    if (url.pathname === `${screeningPath}/draft` && method === "PUT") return screeningDraft.PUT(request);
    const resume = /^\/api\/member\/screening\/([^/]+)\/resume$/.exec(url.pathname);
    if (resume && method === "GET") {
      return screeningResume.GET(request, { params: Promise.resolve({ assignmentId: resume[1] }) });
    }
    const cmd = /^\/api\/cmd\/([a-z_.]+)$/.exec(url.pathname);
    if (cmd && method === "POST") return command.POST(request, { params: Promise.resolve({ name: cmd[1] }) });
    const document = /^\/api\/member\/evaluations\/([^/]+)\/documents\/([^/]+)$/.exec(url.pathname);
    if (document && method === "GET") {
      return evaluationDocument.GET(request, { params: Promise.resolve({
        assignmentId: decodeURIComponent(document[1]), documentId: decodeURIComponent(document[2]),
      }) });
    }
    const assignment = /^\/api\/member\/evaluations\/([^/]+)(\/draft)?$/.exec(url.pathname);
    if (assignment) {
      const params = { params: Promise.resolve({ assignmentId: assignment[1] }) };
      if (!assignment[2] && method === "POST") return evaluation.POST(request, params);
      if (assignment[2] && method === "GET") return evaluationDraft.GET(request, params);
      if (assignment[2] && method === "PUT") return evaluationDraft.PUT(request, params);
    }
    throw new Error(`Unexpected rehearsal request: ${method} ${url.pathname}`);
  }

  function requestFrom(request) {
    return new NextRequest(request.url(), {
      method: request.method(), headers: request.headers(), body: request.postDataBuffer() ?? undefined,
    });
  }

  async function withPage(user, fixture, run, reviewFixture) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    let requestFailure;
    const refused = [];
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      try {
        if (reviewFixture && url.pathname === reviewHarness) {
          const snapshot = await actor.run(user, () => reviewFixture(url));
          return route.continue({ headers: {
            ...request.headers(), "x-mecg-synthetic-review": JSON.stringify(snapshot),
          } });
        }
        if (url.pathname === "/applicant" && fixture.stage === "application") {
          const statusUrl = new URL("/api/apply/status", origin);
          statusUrl.searchParams.set("cycleId", fixture.cycleId);
          const response = await actor.run(user, () => dispatch(new NextRequest(statusUrl)));
          const body = await response.json();
          assert.equal(body.application?.submitted, true);
          assert.equal(body.application?.applicationId, url.searchParams.get("submitted"));
          return route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Submission confirmed</h1>" });
        }
        if (url.pathname.startsWith("/api/") || url.pathname === "/member/calibration/acknowledge") {
          const response = await actor.run(user, () => dispatch(requestFrom(request)));
          const body = Buffer.from(await response.arrayBuffer());
          if (!response.ok) refused.push(`${request.method()} ${url.pathname}: ${response.status} ${body.toString("utf8", 0, 300)}`);
          return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body });
        }
        return route.continue();
      } catch (error) {
        requestFailure ??= error;
        return route.abort();
      }
    });
    try {
      const url = new URL(reviewFixture ? reviewHarness : harness, origin);
      if (reviewFixture) url.searchParams.set("cycleId", fixture.cycleId);
      else url.searchParams.set("fixture", JSON.stringify(fixture));
      await page.goto(url.href);
      await expect(page.locator("[data-application-harness-ready=true]")).toBeAttached();
      return await run(page);
    } catch (error) {
      if (requestFailure) throw requestFailure;
      const feedback = await page.getByRole("alert").allTextContents();
      throw new Error(`Browser stage ${fixture.stage} failed. ${[...refused, ...feedback].filter(Boolean).join(" ")}`, { cause: error });
    } finally {
      await context.close();
    }
  }

  async function receipt(page, path, action) {
    const [received] = await Promise.all([
      page.waitForResponse((value) => new URL(value.url()).pathname === path && value.request().method() === "POST"),
      action(),
    ]);
    const body = await received.json();
    assert.ok(received.ok(), `${path} failed (${received.status()}): ${body.error ?? body.code ?? "No receipt"}`);
    return { request: received.request(), status: received.status(), body };
  }

  async function withMemberships(user, cycleId) {
    const grants = await result("read the actor's local memberships", user.client.from("memberships")
      .select("cycle_id,role,active").eq("cycle_id", cycleId).eq("user_id", user.appId));
    return { ...user, memberships: grants.map(({ cycle_id: cycleId, role, active }) => ({ cycleId, role, active })) };
  }

  async function reviewProjection(user, cycleId) {
    const { loadMemberWork } = await import("../../src/lib/member-work.ts");
    const cycle = await result("read the selected cycle as the reviewer", user.client.from("rush_cycles")
      .select("id,name,status,hash_stage").eq("id", cycleId).single());
    const viewer = await withMemberships(user, cycleId);
    const membership = { ...viewer.memberships[0], cycle };
    viewer.memberships = [membership];
    const { tasks, visible, editableRoundWork, speedDatingRoster } = await loadMemberWork({
      supabase: user.client, user: { ...viewer, id: viewer.appId }, membership, full: false,
    });
    const rubrics = Object.fromEntries(visible.map(({ rounds }) => {
      const rubric = [...rounds.rubrics].sort((a, b) => b.version - a.version)[0];
      return [rounds.id, {
        id: rubric.id, minimumObservedCriteria: rubric.minimum_observed_criteria,
        criteria: [...rubric.rubric_criteria].sort((a, b) => a.position - b.position),
      }];
    }));
    return { tasks: tasks.filter((task) => task.review), rubrics, editableRoundWork, speedDatingRoster };
  }

  const click = (page, label) => page.getByRole("button", { name: label, exact: true }).click();
  const confirm = (page, label) => page.getByRole("dialog").getByRole("button", { name: label, exact: true }).click();

  async function submitEvaluation(page, assignmentId) {
    await page.locator("label").filter({ has: page.getByRole("radio", { name: /^Score 4:/ }) }).click();
    await page.getByLabel("Overall observable evidence").fill("Observed a clear recommendation explained with synthetic evidence.");
    await expect(page.getByText("Draft saved across devices.", { exact: true })).toBeVisible();
    await click(page, "Review evaluation");
    const { body } = await receipt(page, `/api/member/evaluations/${assignmentId}`, () => click(page, "Confirm and lock evaluation"));
    return body.id;
  }

  const screeningResumePath = (assignmentId) => `${screeningPath}/${encodeURIComponent(assignmentId)}/resume`;

  return {
    async advanceSpeedDating(user, cycleId, applicationId) {
      const operator = await withMemberships(user, cycleId);
      const url = new URL("/api/cmd/application.advance_speed_dating", origin);
      const commandId = crypto.randomUUID();
      const run = () => actor.run(operator, () => dispatch(new NextRequest(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": commandId },
        body: JSON.stringify({ cycleId, applicationIds: [applicationId] }),
      })));
      const response = await run();
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      assert.equal(body.commandId, commandId);
      const replay = await run();
      assert.equal(replay.status, response.status);
      assert.deepEqual(await replay.json(), body);
      return body.result.id;
    },
    async rateSpeedDating(user, roster, score) {
      return withPage(user, { stage: "speed-dating", roster }, async (page) => {
        const continueReviewing = page.getByRole("button", { name: "Continue reviewing" });
        await expect(continueReviewing).toHaveCount(0);
        const { body } = await receipt(page, speedDatingRatingsPath, () =>
          page.getByRole("button", { name: new RegExp(`^${score},`) }).click());
        await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        assert.equal(body.applicationId, roster.applicants[0].applicationId);
        assert.equal(body.score, score);
        await expect(continueReviewing).toBeEnabled();
      });
    },
    async finishSpeedDatingInQueue(user, cycleId, applicationId, score) {
      const marker = mock.module("server-only", { exports: {} });
      try {
        await withPage(user, { stage: "review-queue", cycleId }, async (page) => {
          await expect(page.getByRole("heading", { name: "Rate your conversations" })).toBeVisible();
          const next = page.getByRole("button", { name: "Continue reviewing" });
          await expect(next).toHaveCount(0);
          const { body } = await receipt(page, speedDatingRatingsPath, () =>
            page.getByRole("button", { name: new RegExp(`^${score},`) }).click());
          assert.equal(body.applicationId, applicationId);
          assert.equal(body.score, score);
          await expect(next).toBeEnabled();
          await next.click();
          await expect(page.getByRole("heading", { name: "No reviews waiting" })).toBeVisible();
          await expect(page.getByRole("button", { name: "Continue reviewing" })).toHaveCount(0);
          const projection = await actor.run(user, () => reviewProjection(user, cycleId));
          assert.deepEqual(projection.editableRoundWork, [{ href: "/member/speed-dating", label: "Edit Speed Dating ratings" }]);
        }, (url) => {
          assert.equal(url.searchParams.get("cycleId"), cycleId);
          return reviewProjection(user, cycleId);
        });
      } finally {
        marker.restore();
      }
    },
    async screeningResumeStatus(user, assignmentId) {
      const url = new URL(screeningResumePath(assignmentId), origin);
      const response = await actor.run(user, () => dispatch(new NextRequest(url)));
      await response.arrayBuffer();
      return response.status;
    },
    async screen(user, fixture, expectedBytes) {
      return withPage(user, { ...fixture, stage: "screening" }, async (page) => {
        const resume = await page.evaluate(async (path) => {
          const response = await fetch(path);
          return {
            status: response.status,
            contentType: response.headers.get("Content-Type"),
            cacheControl: response.headers.get("Cache-Control"),
            bytes: Array.from(new Uint8Array(await response.arrayBuffer())),
          };
        }, screeningResumePath(fixture.assignmentId));
        assert.deepEqual(resume, {
          status: 200, contentType: "application/pdf", cacheControl: "private, no-store", bytes: Array.from(expectedBytes),
        });

        const evidence = "The synthetic application explains a concrete action and its outcome.";
        const rationale = page.getByRole("textbox", { name: "Recommendation rationale and overall evidence", exact: true });
        const rating = page.getByRole("radio", { name: /^Score 4:/ });
        const recommendation = page.getByRole("combobox", { name: "Recommendation", exact: true });
        await page.locator("label").filter({ has: rating }).click();
        await rationale.fill(evidence);
        await recommendation.selectOption("ADVANCE");
        await expect(page.getByText("Private draft saved across devices.", { exact: true })).toBeVisible();

        // Reopen in a new tab so recovery depends on the server, not session storage.
        return withPage(user, { ...fixture, stage: "screening" }, async (reopened) => {
          await expect(reopened.getByRole("radio", { name: /^Score 4:/ })).toBeChecked();
          await expect(reopened.getByRole("textbox", { name: "Recommendation rationale and overall evidence", exact: true })).toHaveValue(evidence);
          await expect(reopened.getByRole("combobox", { name: "Recommendation", exact: true })).toHaveValue("ADVANCE");
          await click(reopened, "Review before submitting");
          const { body } = await receipt(reopened, screeningPath, () => click(reopened, "Submit locked review"));
          assert.equal(body.kind, "submitted");
          assert.equal(body.assignmentId, fixture.assignmentId);
          assert.equal(body.nextAssignmentId, null);
          return body.reviewId;
        });
      });
    },
    async submitApplication(user, fixture) {
      return withPage(user, { ...fixture, stage: "application" }, async (page) => {
        for (let i = 0; i < 3; i += 1) await click(page, "Continue");
        await page.getByRole("checkbox").check();
        const { request, status, body } = await receipt(page, "/api/apply", () => click(page, "Submit application"));
        await expect(page.getByRole("heading", { name: "Submission confirmed" })).toBeVisible();
        const replay = await actor.run(user, () => dispatch(requestFrom(request)));
        assert.equal(replay.status, status, "Replaying the browser submission returns the existing receipt");
        assert.deepEqual(await replay.json(), body);
        return body.applicationId;
      });
    },
    async takeHomeDownloadStatus(user, assignmentId, documentId) {
      const path = `/api/member/evaluations/${encodeURIComponent(assignmentId)}/documents/${encodeURIComponent(documentId)}`;
      const response = await actor.run(user, () => dispatch(new NextRequest(new URL(path, origin))));
      await response.arrayBuffer();
      return response.status;
    },
    async evaluate(user, fixture, expectedFile) {
      return withPage(user, { ...fixture, stage: "evaluation", calibrated: false }, async (page) => {
        await page.getByRole("checkbox").check();
        await receipt(page, "/member/calibration/acknowledge", () => click(page, "Acknowledge and continue reviewing"));
        if (expectedFile) {
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            page.getByRole("link", { name: `Download ${expectedFile.name}`, exact: true }).click(),
          ]);
          assert.equal(download.suggestedFilename(), expectedFile.name);
          assert.deepEqual(new Uint8Array(await readFile(await download.path())), expectedFile.bytes);
        }
        const evaluationId = await submitEvaluation(page, fixture.assignmentId);
        await expect(page.getByText("Evaluation submitted and locked.")).toBeVisible();
        return evaluationId;
      });
    },
    async reviewQueue(user, { cycleId, alternateCycleId, roundId, firstAssignmentId }) {
      const marker = mock.module("server-only", { exports: {} });
      try {
        async function snapshot(url) {
          const selectedCycle = url.searchParams.get("cycleId");
          assert.ok([cycleId, alternateCycleId].includes(selectedCycle));
          return { ...await reviewProjection(user, selectedCycle), alternateCycleId };
        }

        await withPage(user, { stage: "review-queue", cycleId }, async (page) => {
          const title = (name) => page.getByRole("heading", { name, exact: true });
          const officerLink = page.getByRole("region", { name: "Needs you" })
            .getByRole("link", { name: /Calibrate for Synthetic review round/ });
          const destination = new URL(await officerLink.getAttribute("href"), origin);
          assert.equal(destination.pathname, "/review");
          assert.equal(destination.searchParams.get("cycleId"), cycleId);
          assert.equal(destination.searchParams.get("round"), roundId);
          assert.equal(destination.searchParams.get("task"), `calibration:${roundId}`);
          const oldLink = new URL(`${reviewHarness}${destination.search}`, origin);
          oldLink.searchParams.delete("round");

          await page.getByRole("navigation", { name: "My Work" })
            .getByRole("link", { name: "Calibrate for Synthetic review round" }).click();
          await expect(title("Calibrate for Synthetic review round")).toBeVisible();
          await page.getByRole("checkbox").check();
          await receipt(page, "/member/calibration/acknowledge", () => click(page, "Acknowledge and continue reviewing"));
          await expect(title("Evaluate Synthetic applicant A")).toBeVisible();

          // An older saved calibration link still resolves to its own round.
          await page.goto(oldLink.href);
          await expect(title("Evaluate Synthetic applicant A")).toBeVisible();
          await page.getByRole("navigation", { name: "My Work" })
            .getByRole("link", { name: "Evaluate Synthetic applicant A" }).click();
          await submitEvaluation(page, firstAssignmentId);
          await expect(title("Evaluate Synthetic applicant B")).toBeVisible();

          await page.getByRole("link", { name: "Switch synthetic cycle" }).click();
          await expect(page).toHaveURL(`${origin}${reviewHarness}?cycleId=${alternateCycleId}`);
          await expect(title("No reviews waiting")).toBeVisible();
          await expect(page.getByRole("navigation", { name: "My Work" }).getByRole("link")).toHaveCount(0);
        }, snapshot);
      } finally {
        marker.restore();
      }
    },
    async recordFinalHash(officer, reviewer, outsider, { cycleId, applicationId }) {
      const facilitator = await withMemberships(officer, cycleId);
      const post = (user, path, body) => actor.run(user, () => dispatch(new NextRequest(new URL(path, origin), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      })));
      const vote = (user) => post(user, hashVotesPath, { applicationId, cycleId, stage: "FINAL", vote: "YES", note: "" });
      return withPage(facilitator, { stage: "final-hash", cycleId, applicationId }, async (page) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await receipt(page, "/api/cmd/hash.open_ballot", () => click(page, "Open voting"));
        await expect(page.getByRole("heading", { name: "Blind voting open" })).toBeVisible();
        const deniedVote = await vote(outsider);
        assert.equal(deniedVote.status, 403);
        for (const voter of [officer, reviewer]) {
          const saved = await vote(voter);
          assert.deepEqual(await saved.json(), { ok: true });
          assert.equal(saved.status, 200);
        }
        const ownVotes = await result("read only the reviewer's final vote", reviewer.client.from("hash_votes")
          .select("voter_id,vote").eq("cycle_id", cycleId).eq("application_id", applicationId).eq("stage", "FINAL"));
        assert.deepEqual(ownVotes, [{ voter_id: reviewer.appId, vote: "YES" }]);
        const liveBallot = await result("read the reviewer's live ballot", reviewer.client.rpc("member_hash_live", {
          target_cycle_id: cycleId, target_application_id: applicationId,
        }));
        assert.deepEqual(liveBallot.openApplicationIds, [applicationId]);
        assert.ok(!["tally", "yes", "no", "unsure"].some((field) => Object.hasOwn(liveBallot, field)));
        await expect(page.getByText("Quorum met", { exact: false })).toBeVisible();
        await expect(page.locator(".room-distribution")).toHaveCount(0);
        const { body: seal } = await receipt(page, "/api/cmd/hash.seal_ballot", () => click(page, "Seal ballot"));
        assert.deepEqual(seal.result.tally, { applicationId, total: 2, quorum: 2, yes: 0, no: 0, unsure: 0, outcome: "SEALED" });
        await expect(page.getByRole("heading", { name: "Ballot sealed" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Record result" })).toHaveCount(0);
        const earlyResult = await post(facilitator, hashResultsPath, { applicationId });
        assert.equal(earlyResult.ok, false, "An unrevealed result must not produce a decision");
        assert.match((await earlyResult.json()).error, /revea.*sealed ballot/i);
        const { body: reveal } = await receipt(page, "/api/cmd/hash.reveal_ballot", () => click(page, "Reveal result"));
        assert.deepEqual(reveal.result.tally, { applicationId, total: 2, quorum: 2, yes: 2, no: 0, unsure: 0, outcome: "OFFER" });
        await expect(page.getByRole("heading", { name: "Accepted" })).toBeVisible();
        await expect(page.locator(".room-distribution")).toBeVisible();
        const { body } = await receipt(page, hashResultsPath, () => click(page, "Record result"));
        const replay = await post(facilitator, hashResultsPath, { applicationId });
        assert.equal(replay.status, 201);
        assert.deepEqual(await replay.json(), body, "Recording again returns the same locked decision");
        return body;
      });
    },
    async recommend(user, applicationId) {
      return withPage(user, { stage: "decision", applicationId }, async (page) => {
        await page.getByLabel("Decision outcome").selectOption("OFFER");
        await page.getByLabel("Evidence-based reason").fill("Synthetic release rehearsal");
        const { body } = await receipt(page, "/api/cmd/decision.record", () => click(page, "Recommend"));
        return body.result;
      });
    },
    async approve(user, decisionId) {
      return withPage(user, { stage: "approval", decisionId }, async (page) => {
        await click(page, "Approve");
        const { body } = await receipt(page, "/api/cmd/decision.approve", () => confirm(page, "Approve"));
        return body.result;
      });
    },
    async release(user, decisionId) {
      return withPage(user, { stage: "release", decisionId }, async (page) => {
        await click(page, "Release outcome");
        const { body } = await receipt(page, "/api/cmd/decision.release", () => confirm(page, "Release to applicant"));
        await expect(page.getByText("Outcome released to the applicant. Notification is queued.")).toBeVisible();
        return body.result;
      });
    },
    async accept(user, applicationId) {
      return withPage(user, { stage: "offer", applicationId }, async (page) => {
        await click(page, "Accept offer");
        const { body } = await receipt(page, "/api/cmd/offer.respond", () => click(page, "Confirm acceptance"));
        await expect(page.getByText("We've recorded your acceptance.", { exact: false })).toBeVisible();
        return body.result;
      });
    },
    async archiveThroughCompatibilityRoute(user, cycleId) {
      const board = await withMemberships(user, cycleId);
      const path = new URL("/api/admin/cycle-records", origin);
      path.searchParams.set("cycleId", cycleId);
      const exportResponse = await actor.run(board, () => cycleRecords.GET(new NextRequest(path)));
      assert.equal(exportResponse.status, 403);
      const archive = () => actor.run(board, () => cycleRecords.POST(new NextRequest(path, { method: "POST" })));
      const first = await archive();
      assert.equal(first.status, 200);
      assert.deepEqual(await first.json(), { ok: true, changed: true });
      assert.deepEqual(await (await archive()).json(), { ok: true, changed: false });
    },
    async archive(user, cycleId) {
      return withPage(user, { stage: "archive", cycleId }, async (page) => {
        await page.getByLabel("I confirm that this cycle is ready to archive.").check();
        const { body } = await receipt(page, "/api/cmd/cycle.transition", () => click(page, "Archive cycle"));
        return body.result;
      });
    },
    async [Symbol.asyncDispose]() {
      try { await browser.close(); }
      finally { for (const stub of stubs.reverse()) stub.restore(); }
    },
  };
}
