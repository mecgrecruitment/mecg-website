import test from "node:test";
import assert from "node:assert/strict";
import type { PublicRecruitmentEvent } from "./public-recruitment.ts";
import { isTodayInAnnArbor, mapsUrl, nextRushEvent } from "./rush-week.ts";

const event = (id: string, startsAt: string, endsAt: string | null = null): PublicRecruitmentEvent => ({ id, name: id, kind: "INFO", startsAt, endsAt, location: "GG Brown 1504", visibility: "PUBLIC" });

test("no events or only past events means no rush-week card", () => {
  assert.equal(nextRushEvent([]), null);
  assert.equal(nextRushEvent([event("old", "2027-01-05T23:00:00Z", "2027-01-06T01:00:00Z")], new Date("2027-01-10T12:00:00Z")), null);
});

test("the soonest upcoming event wins and today is judged in Ann Arbor time", () => {
  const events = [event("later", "2027-01-14T23:00:00Z"), event("tonight", "2027-01-12T23:30:00Z"), event("also-tonight", "2027-01-13T01:30:00Z")];
  // 2027-01-12 15:00 Detroit. "also-tonight" starts 20:30 Detroit, still the 12th there though the 13th in UTC.
  const next = nextRushEvent(events, new Date("2027-01-12T20:00:00Z"))!;
  assert.equal(next.event.id, "tonight");
  assert.equal(next.today, true);
  assert.equal(next.happeningNow, false);
  assert.equal(next.laterToday, 1);
});

test("an event in progress stays the next event until it ends", () => {
  const next = nextRushEvent([event("now", "2027-01-12T23:00:00Z", "2027-01-13T01:00:00Z")], new Date("2027-01-13T00:00:00Z"))!;
  assert.equal(next.happeningNow, true);
  // Without an end time an event runs two hours.
  assert.equal(nextRushEvent([event("open", "2027-01-12T23:00:00Z")], new Date("2027-01-13T01:30:00Z")), null);
});

test("the map link searches the room in Ann Arbor", () => {
  assert.equal(mapsUrl("GG Brown 1504"), "https://www.google.com/maps/search/?api=1&query=GG%20Brown%201504%2C%20Ann%20Arbor%2C%20MI");
});

test("today is Ann Arbor's date, not UTC's", () => {
  const now = new Date("2027-01-12T20:00:00Z");
  assert.equal(isTodayInAnnArbor("2027-01-13T01:30:00Z", now), true);
  assert.equal(isTodayInAnnArbor("2027-01-13T06:00:00Z", now), false);
});
