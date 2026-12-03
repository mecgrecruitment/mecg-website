import assert from "node:assert/strict";
import test from "node:test";
import { buildCalendar } from "./ics";

test("buildCalendar writes one VEVENT per valid event with escaped text and a default hour", () => {
  const ics = buildCalendar([
    { id: "a", name: "Mass Meeting; all welcome, really", startsAt: "2027-01-21T00:30:00Z", endsAt: null, location: "Chesebrough Auditorium" },
    { id: "b", name: "Broken", startsAt: "not a date" },
  ], { name: "MECG Winter 2027", now: new Date("2026-12-01T00:00:00Z") });
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.match(ics, /SUMMARY:Mass Meeting\\; all welcome\\, really\r\n/);
  assert.match(ics, /DTSTART:20270121T003000Z\r\nDTEND:20270121T013000Z/);
  assert.match(ics, /X-WR-CALNAME:MECG Winter 2027/);
  assert.match(ics, /DTSTAMP:20261201T000000Z/);
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
});

test("buildCalendar drops unsafe locations and folds long lines", () => {
  const ics = buildCalendar([{ id: "c", name: "x".repeat(120), startsAt: "2027-01-13T21:00:00Z", location: "javascript:alert(1)" }]);
  assert.doesNotMatch(ics, /LOCATION/);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.match(ics, /\r\n x/);
});
