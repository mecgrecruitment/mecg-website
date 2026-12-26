import assert from "node:assert/strict";
import test from "node:test";
import { groupCaseQualityMessage, isGroupCaseQuality, type GroupCaseQuality } from "./group-case-roster.ts";

const quality: GroupCaseQuality = { valid: false, coverage: 0, observedCount: 0, criteriaCount: 6, minimumObserved: 4, missingRequired: ["Collaboration"] };
test("blocked reviews name every blocker", () => {
  const message = groupCaseQualityMessage(quality);
  assert.match(message, /does not yet count/);
  assert.match(message, /0 of 4 minimum observations/);
  assert.match(message, /required: Collaboration/);
  assert.match(message, /0% weighted coverage; 75% needed/);
});

test("client trusts server validity rather than reproducing its predicate", () => {
  assert.equal(groupCaseQualityMessage({ ...quality, valid: true }), "Your review meets the grading requirements.");
  assert.match(groupCaseQualityMessage(undefined), /unavailable/);
  assert.match(groupCaseQualityMessage(null), /does not confirm/);
});

test("malformed quality is rejected", () => {
  assert.equal(isGroupCaseQuality(quality), true);
  for (const invalid of [{ ...quality, valid: "true" }, { ...quality, coverage: Infinity }, { ...quality, missingRequired: [12] }, { ...quality, observedCount: -1 }, { ...quality, coverage: 1.1 }]) {
    assert.equal(isGroupCaseQuality(invalid), false);
  }
});
