import test from "node:test";
import assert from "node:assert/strict";
import { isTodayInAnnArbor, mapsUrl, nextRushEvent } from "./rush-week.ts";

test("today is Ann Arbor's date, not UTC's", () => {
  const now = new Date("2027-01-12T20:00:00Z");
  assert.equal(isTodayInAnnArbor("2027-01-13T01:30:00Z", now), true);
  assert.equal(isTodayInAnnArbor("2027-01-13T06:00:00Z", now), false);
});
