import assert from "node:assert/strict";
import test from "node:test";
import { memberTaskHref, orderedWorkTasks, reviewRoundPath, reviewTaskHref, reviewWorkTasks, roundWorkOpen, selectReviewTask, taskDeadline, type MemberWorkTask } from "./work-tasks";
import { switchedWorkspaceHref } from "@/lib/workspace-cycle-url";
import { observationFailure } from "./event/observation-state";

test("published, expired and invalid-deadline rounds never invite writable grading", () => {
  const now = Date.parse("2026-10-17T12:00:00Z");
  assert.equal(roundWorkOpen({ status: "PUBLISHED", closes_at: null }, now), false);
  assert.equal(roundWorkOpen({ status: "ACTIVE", closes_at: "invalid" }, now), false);
  assert.equal(roundWorkOpen({ status: "ACTIVE", closes_at: "2026-10-16T12:00:00Z" }, now), false);
  assert.equal(roundWorkOpen({ status: "ACTIVE", closes_at: null }, now), true);
  assert.equal(roundWorkOpen({ status: "ACTIVE", closes_at: "2026-10-18T12:00:00Z" }, now), true);
});

test("actual deadlines come before undated work without fabricating urgency", () => {
  const tasks = [
    { href: "/event", label: "Event observations", detail: "Open", dueAt: taskDeadline(null) },
    { href: "/screening", label: "Application review", detail: "Due today", dueAt: taskDeadline("2026-10-17T18:00:00Z") },
    { href: "/evaluation", label: "Evaluation", detail: "Due tomorrow", dueAt: taskDeadline("2026-10-18T18:00:00Z") },
  ];
  assert.deepEqual(orderedWorkTasks(tasks).map((task) => task.href), ["/screening", "/evaluation", "/event"]);
  assert.equal(tasks[0].href, "/event");
  assert.equal(taskDeadline("invalid"), Infinity);
});

test("only an explicit closure response labels event observations closed", () => {
  assert.match(observationFailure({ code: "42501", message: "observations are closed" }).title, /window is closed/);
  assert.match(observationFailure({ code: "42501", message: "check in to this event first" }).title, /Check-in is required/);
  assert.match(observationFailure({ code: "42501", message: "observations unavailable" }).title, /unavailable/);
  assert.match(observationFailure({ message: "Failed to fetch" }).title, /could not be loaded/);
  assert.doesNotMatch(observationFailure({ message: "Failed to fetch" }).title, /closed/);
});

test("the focused review flow keeps task scope and protects blind screening", () => {
  const tasks: MemberWorkTask[] = [
    { href: "/member/event", label: "Event", detail: "", dueAt: 10 },
    { href: "/member/screening/review", label: "Screen candidate", detail: "", dueAt: 20, review: { kind: "screening", id: "candidate/one" } },
    { href: "/member/group-case", label: "Grade Group Case", detail: "", dueAt: 30, review: { kind: "group-case", id: "group" } },
  ];
  assert.deepEqual(reviewWorkTasks(tasks, false).map((task) => task.review.kind), ["screening", "group-case"]);
  const blind = reviewWorkTasks(tasks, true);
  assert.deepEqual(blind.map((task) => task.review.kind), ["screening"]);
  const href = reviewTaskHref(blind[0].review, "synthetic-cycle");
  assert.equal(href, "/review?task=screening%3Acandidate%2Fone&cycleId=synthetic-cycle");
  assert.equal(switchedWorkspaceHref(href, "second-cycle"), "/review?cycleId=second-cycle");
});

test("calibration and locked evaluations continue in the round until it runs out of work", () => {
  const first = { kind: "evaluation" as const, id: "earlier", roundId: "other" };
  const next = { kind: "evaluation" as const, id: "next", roundId: "written" };
  const reviews = reviewWorkTasks([first, next].map((review) => ({
    review, href: "/member", label: "Synthetic evaluation", detail: "", dueAt: 10,
  })), false);
  assert.equal(selectReviewTask(reviews, undefined, "written")?.review.id, "next");
  assert.equal(selectReviewTask(reviews, "calibration:written", undefined)?.review.id, "next");
  assert.equal(reviewTaskHref({ kind: "calibration", id: "written" }, "cycle-one"),
    "/review?task=calibration%3Awritten&round=written&cycleId=cycle-one");
  assert.equal(selectReviewTask(reviews, "evaluation:completed", "written")?.review.id, "next");
  assert.equal(selectReviewTask(reviews, "evaluation:earlier", "written")?.review.id, "earlier");
  assert.equal(selectReviewTask(reviews, undefined, "completed-round")?.review.id, "earlier");
  assert.equal(selectReviewTask([], undefined, "written"), undefined);
  assert.equal(reviewRoundPath("round/id"), "/review?round=round%2Fid");
  const href = memberTaskHref(reviews[1], "cycle-one");
  assert.equal(href, "/review?task=evaluation%3Anext&round=written&cycleId=cycle-one");
  assert.equal(switchedWorkspaceHref(href, "cycle-two"), "/review?cycleId=cycle-two");
});
