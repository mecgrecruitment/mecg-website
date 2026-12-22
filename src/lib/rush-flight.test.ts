import assert from "node:assert/strict";
import test from "node:test";
import { rushFlightPath } from "./rush-flight";

test("the flight is longer between dates that are further apart, and passes every day between them once", () => {
  const { stops, days } = rushFlightPath(["2027-01-13T16:00:00-05:00", "2027-01-15T13:00:00-05:00", "2027-01-20T19:30:00-05:00"]);
  assert.equal(stops[0].z, 0);
  assert.ok(stops[2].z - stops[1].z > stops[1].z - stops[0].z);
  assert.deepEqual(days.map(day => day.label), ["14", "16", "17", "18", "19"]);
  assert.ok(days.every((day, index) => index === 0 || day.z > days[index - 1].z));
  assert.equal(stops[2].share, 1);
});

test("same-day events and a late evening event keep separate stops on the Ann Arbor calendar", () => {
  // 9 PM in Ann Arbor on the 20th is already the 21st in UTC.
  const { stops, days } = rushFlightPath(["2027-01-20T14:00:00-05:00", "2027-01-20T21:00:00-05:00"]);
  assert.ok(stops[1].z > stops[0].z);
  assert.deepEqual(days, []);
  assert.deepEqual(rushFlightPath(["2027-01-20T14:00:00-05:00"]).stops.map(stop => stop.share), [0]);
});
