import assert from "node:assert/strict";
import test from "node:test";
import { formatRushTimeRange, isRushEventOver, rushDateParts, rushGapLabel, rushMonths } from "./rush-dates";
import { publicRushSchedule } from "./public-rush-schedule";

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
  assert.equal(isRushEventOver(start, "2027-01-14T01:00:00Z", Date.parse("2027-01-14T01:00:00Z")), true);
  assert.equal(isRushEventOver(start, null, Date.parse("2027-01-14T00:30:00Z")), false);
  assert.equal(isRushEventOver(start, null, Date.parse("2027-01-14T01:30:00Z")), true);
});

test("the public winter schedule matches the announced Eastern dates and drops finished events", () => {
  const recruitment = { kind: "available", cycle: { name: "Fall 2026 Rush" }, events: [] } as const;
  const now = Date.parse("2026-12-06");
  assert.deepEqual(publicRushSchedule({ ...recruitment, events: [] }, now).events.map(event => {
    const date = rushDateParts(event.startsAt, event.endsAt);
    return [event.name, date.day, date.time];
  }), [
    ["Union Winterfest", "13", "4–7 PM"],
    ["North Winterfest", "15", "1–4 PM"],
    ["Mass Meeting", "20", "7:30–9 PM"],
    ["Professional Panel", "26", "7:30–9 PM"],
    ["Meet the Members", "28", "6–7:30 PM"],
  ]);
  const later = publicRushSchedule({ ...recruitment, events: [] }, Date.parse("2027-01-14T00:00:00Z"));
  assert.equal(later.events[0]?.name, "North Winterfest");
  assert.deepEqual(publicRushSchedule({ ...recruitment, events: [] }, Date.parse("2027-01-29T00:30:00Z")).events, []);
  const winter = { ...recruitment, cycle: { name: "Winter 2027 Rush" }, events: [] };
  assert.deepEqual(publicRushSchedule(winter, now).events, []);
});

test("the timeline counts calendar days between events in Ann Arbor", () => {
  // 13 Jan 6 PM and 15 Jan 7 PM Eastern.
  assert.equal(rushGapLabel("2027-01-13T23:00:00Z", "2027-01-16T00:00:00Z"), "2 days later");
  // 11 PM Eastern one night to 9 AM the next morning is the next day, not the same UTC date.
  assert.equal(rushGapLabel("2027-01-20T04:00:00Z", "2027-01-20T14:00:00Z"), "Next day");
  assert.equal(rushGapLabel("2027-01-20T14:00:00Z", "2027-01-20T22:00:00Z"), "Same day");
  // A gap across the March clock change still counts whole days.
  assert.equal(rushGapLabel("2027-03-12T23:00:00Z", "2027-03-15T22:00:00Z"), "3 days later");
});

test("calendar groups local dates, links the first event on a shared day and handles leap years", () => {
  const [feb, mar] = rushMonths([
    { id: "a", name: "Panel", startsAt: "2028-02-29T22:00:00Z" },
    { id: "b", name: "Social", startsAt: "2028-03-01T01:00:00Z" },
    { id: "c", name: "Meeting", startsAt: "2028-03-01T22:00:00Z" },
  ]);
  assert.equal(feb.length, 29);
  assert.equal(feb.offset, 2);
  assert.deepEqual(feb.days.get(29), { id: "a", names: ["Panel", "Social"], label: "February 29, 2028" });
  assert.equal(mar.label, "March 2028");
  assert.equal(mar.days.get(1)?.id, "c");
});
