import assert from "node:assert/strict";
import test from "node:test";
import { NO_NAV_CONTEXT, parseNavContextPayload } from "./workspace-navigation.ts";

const GOOD = { cycleId: "c1", leadsProject: true, context: { hasSpeedDatingRound: true, hasGroupCaseWork: false, isScreeningReviewer: true, openScreeningCount: 3.9, hasGradingEvent: false } };

test("a nav payload for the asked cohort parses and counts are whole numbers", () => {
  const parsed = parseNavContextPayload(GOOD, "c1");
  assert.equal(parsed?.context.openScreeningCount, 3);
  assert.equal(parsed?.context.hasSpeedDatingRound, true);
  assert.equal(parsed?.leadsProject, true);
});

test("a payload for another cohort, or a malformed one, is rejected so a late reply cannot show the wrong links", () => {
  assert.equal(parseNavContextPayload(GOOD, "c2"), null);
  assert.equal(parseNavContextPayload(null, "c1"), null);
  assert.equal(parseNavContextPayload({ ...GOOD, leadsProject: "yes" }, "c1"), null);
  assert.equal(parseNavContextPayload({ cycleId: "c1", leadsProject: false }, "c1"), null);
});

test("an unknown cohort's task links default to hidden", () => {
  assert.deepEqual(Object.values(NO_NAV_CONTEXT).filter(Boolean), []);
});
