import assert from "node:assert/strict";
import test from "node:test";
import { nextQuestionKey } from "./questions";

test("a new question takes the first unused key", () => {
  assert.equal(nextQuestionKey([]), "question_1");
  // question_1 was removed: the count would give question_2 again.
  assert.equal(nextQuestionKey([{ key: "question_2" }]), "question_1");
  assert.equal(nextQuestionKey([{ key: "question_1" }, { key: "question_2" }]), "question_3");
});
