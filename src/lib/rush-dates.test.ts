import assert from "node:assert/strict";
import test from "node:test";
import { formatRushTimeRange, isRushEventOver, rushDateParts } from "./rush-dates";

test("rush times drop zero minutes and share the period when they can", () => {
  assert.equal(formatRushTimeRange("2027-01-13T23:00:00Z", "2027-01-14T01:00:00Z"), "6–8 PM");
  assert.equal(formatRushTimeRange("2027-01-19T00:30:00Z", "2027-01-19T01:30:00Z"), "7:30–8:30 PM");
  assert.equal(formatRushTimeRange("2027-01-19T16:30:00Z", "2027-01-19T18:00:00Z"), "11:30 AM–1 PM");
  assert.equal(formatRushTimeRange("2027-01-25T22:00:00Z", null), "5 PM");
});

test("rush date parts use Ann Arbor's calendar day", () => {
  // 11 PM UTC on January 13 is still 6 PM on January 13 in Ann Arbor; 1 AM UTC on the 21st is the 20th there.
  assert.deepEqual(rushDateParts("2027-01-13T23:00:00Z", "2027-01-14T01:00:00Z"), { month: "Jan", day: "13", weekday: "Wed", time: "6–8 PM" });
  assert.equal(rushDateParts("2027-01-21T01:00:00Z").day, "20");
  assert.equal(rushDateParts("2026-09-02T22:00:00Z", "2026-09-03T00:00:00Z").time, "6–8 PM");
});

test("an event is over after it ends, or two hours after an open-ended start", () => {
  const start = "2027-01-13T23:00:00Z";
  assert.equal(isRushEventOver(start, "2027-01-14T01:00:00Z", Date.parse("2027-01-14T00:59:00Z")), false);
  assert.equal(isRushEventOver(start, "2027-01-14T01:00:00Z", Date.parse("2027-01-14T01:01:00Z")), true);
  assert.equal(isRushEventOver(start, null, Date.parse("2027-01-14T00:30:00Z")), false);
  assert.equal(isRushEventOver(start, null, Date.parse("2027-01-14T01:30:00Z")), true);
});
