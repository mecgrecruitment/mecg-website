import assert from "node:assert/strict";
import test from "node:test";
import { PIPELINE_STATUSES } from "@/lib/workflow";
import { evaluationSummary, nextActionFor, tallyEvaluations } from "./roster-facts.ts";

test("every status has a next action in plain words", () => {
  for (const status of PIPELINE_STATUSES) {
    const action = nextActionFor(status, true);
    assert.ok(action.length > 10, status);
    assert.doesNotMatch(action, /[A-Z]{3,}_/, status);
  }
});

test("a submitted application without a resume says so, and nothing else does", () => {
  assert.match(nextActionFor("SUBMITTED", false), /Resume is still missing/);
  assert.doesNotMatch(nextActionFor("SUBMITTED", true), /missing/);
  assert.doesNotMatch(nextActionFor("ELIGIBLE", false), /missing/);
});

test("evaluation counts total every assignment and count only unvoided submitted or locked work", () => {
  const counts = tallyEvaluations([
    { application_id: "a", evaluations: [{ status: "SUBMITTED", voided_at: null }] },
    { application_id: "a", evaluations: [{ status: "LOCKED", voided_at: null }] },
    { application_id: "a", evaluations: [{ status: "DRAFT", voided_at: null }] },
    { application_id: "a", evaluations: [{ status: "SUBMITTED", voided_at: "2026-11-01T00:00:00Z" }] },
    { application_id: "a", evaluations: null },
    { application_id: "b", evaluations: [] },
  ]);
  assert.deepEqual(counts.get("a"), { submitted: 2, total: 5 });
  assert.deepEqual(counts.get("b"), { submitted: 0, total: 1 });
  assert.equal(counts.get("c"), undefined);
});

test("a superseded draft followed by its replacement counts the assignment once", () => {
  const counts = tallyEvaluations([{
    application_id: "a",
    evaluations: [{ status: "SUPERSEDED", voided_at: null }, { status: "SUBMITTED", voided_at: null }],
  }]);
  assert.deepEqual(counts.get("a"), { submitted: 1, total: 1 });
});

test("the summary reads naturally and is null when the viewer may not see scores", () => {
  assert.equal(evaluationSummary({ submitted: 3, total: 4 }), "3 of 4 submitted");
  assert.equal(evaluationSummary({ submitted: 0, total: 0 }), "None assigned");
  assert.equal(evaluationSummary(null), null);
  assert.equal(evaluationSummary(undefined), null);
});
