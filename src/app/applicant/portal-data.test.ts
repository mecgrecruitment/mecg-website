import assert from "node:assert/strict";
import test from "node:test";
import { requestApplicantChange } from "./change";
import { scheduleNextAction } from "./next-action";
import { confirmedBooking, readSchedule, recruitmentDates, scheduleForDisplay, submissionReceipt } from "./portal-data";

const now = Date.parse("2026-10-21T16:00:00Z");
const event = {
  slotId: "event-time", eventId: "e1", eventName: "Group Case",
  startsAt: "2026-10-21T15:00:00Z", endsAt: "2026-10-21T17:00:00Z", location: null,
};
const chat = { slotId: "chat", cycleId: "fall", startsAt: event.startsAt, endsAt: event.endsAt };
const schedule = { rsvps: [event], openBuddy: [], openSlots: [], buddies: [chat] };

test("the application reference requires an owned row, a submitted status and a real date", () => {
  const submitted_at = "2026-10-19T15:01:00.144036+00:00";
  const row = { id: "one", status: "SUBMITTED", submitted_at };
  assert.deepEqual(submissionReceipt(row, "one"), { id: "one", submittedAt: submitted_at });
  assert.equal(submissionReceipt(row, "two"), null);
  for (const bad of ["DRAFT", "NEEDS_INFO", "WITHDRAWN", "OTHER"]) {
    assert.equal(submissionReceipt({ ...row, status: bad }, "one"), null);
  }
  for (const bad of [null, "", "2026-02-30T15:30:00Z", "2026-01-01T15:30:00.1999999Z"]) {
    assert.equal(submissionReceipt({ ...row, submitted_at: bad }, "one"), null);
  }
});

test("a URL cannot assert an absent, stale or different booking", () => {
  const loaded = readSchedule(schedule, false);
  assert.equal(confirmedBooking(loaded, "rsvp", "event-time", now), "Your RSVP is confirmed.");
  assert.equal(confirmedBooking(loaded, "buddy", "chat", now), "Your member chat is booked.");
  assert.equal(confirmedBooking(loaded, "rsvp", "chat", now), null);
  assert.equal(confirmedBooking(loaded, "rsvp", undefined, now), null);
  assert.equal(confirmedBooking(loaded, "schedule", "event-time", now), null);
  assert.equal(confirmedBooking(loaded, "rsvp", "event-time", Date.parse(event.endsAt)), null);
  assert.equal(confirmedBooking(readSchedule(schedule, true), "rsvp", "event-time", now), null);
});

test("a malformed schedule leads to recovery, never a caught-up message", () => {
  for (const invalid of [null, [], {}, { ...schedule, openSlots: null }, { ...schedule, buddies: ["chat"] },
    { ...schedule, rsvps: [{ ...event, endsAt: event.startsAt }] }, { ...schedule, buddies: [{ ...chat, startsAt: "wrong" }] }]) {
    const state = readSchedule(invalid, false);
    assert.equal(state.kind, "unavailable");
    assert.equal(scheduleNextAction({ schedule: state, now }).title, "Your schedule could not be loaded");
  }
  assert.deepEqual(recruitmentDates({ events: { id: "bad" } }), []);
  assert.deepEqual(recruitmentDates({ events: [{ id: "1", name: "Intro", startsAt: "wrong" }] }), []);
});

test("a live appointment stays visible, old times and already booked slots are not choices", () => {
  const later = { ...event, startsAt: "2026-10-21T18:00:00Z", endsAt: "2026-10-21T19:00:00Z" };
  const raw = { ...schedule, openSlots: [{ ...later, id: event.slotId, remaining: 1 }, { ...event, id: "old", remaining: 1 }] };
  const state = readSchedule(raw, false);
  assert.equal(scheduleNextAction({ schedule: state, now }).eyebrow, "Happening now");
  assert.equal(scheduleForDisplay(raw, now).openSlots.length, 0);
  const after = Date.parse(event.endsAt);
  assert.equal(scheduleForDisplay(raw, after).previous.length, 2);
  assert.equal(scheduleNextAction({ schedule: state, now: after }).title, "You're caught up");
});

test("applicant changes require a success receipt and never replay an ambiguous response", async () => {
  const change = { path: "/api/applicant/offer", data: { applicationId: "one", accept: false } } as const;
  let calls = 0;
  for (const response of [new Response(""), Response.json({}), Response.json({ ok: false }),
    Response.json({ ok: true }, { status: 503 }), null]) {
    const result = await requestApplicantChange(change, async () => {
      calls++;
      if (!response) throw new Error("lost response");
      return response;
    });
    assert.equal(result.kind, "unknown");
  }
  assert.equal(calls, 5);
  assert.deepEqual(await requestApplicantChange(change, async () => Response.json({ ok: true })), { kind: "saved" });
  assert.deepEqual(await requestApplicantChange(change, async () => Response.json({ error: "Closed" }, { status: 409 })),
    { kind: "declined", message: "Closed" });
});
