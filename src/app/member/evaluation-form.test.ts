import assert from "node:assert/strict";
import test from "node:test";
import { evaluationSubmissionResult } from "@/lib/evaluation-submission";
import { submissionReply } from "./evaluation-form";

test("a refused submit keeps its reason; a success must name the assignment", () => {
  const refused = submissionReply(false, { error: "Your sign-in expired." }, "a1");
  assert.deepEqual(evaluationSubmissionResult(401, refused), { kind: "unconfirmed", message: "Your sign-in expired." });
  assert.equal(evaluationSubmissionResult(201, submissionReply(true, { id: "e1", assignmentId: "other" }, "a1")).kind, "unconfirmed");
  assert.equal(evaluationSubmissionResult(201, submissionReply(true, { id: "e1", assignmentId: "a1" }, "a1")).kind, "submitted");
});
