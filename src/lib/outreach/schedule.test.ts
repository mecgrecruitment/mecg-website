import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedTime,
  businessDay,
  deliveryPlan,
  followUpDateForReturn,
  isWinterStart,
  lastStartDay,
  plannedDates,
  sendWindow,
} from "./schedule.ts";
import { dispatchMismatch } from "./events.ts";

const zone = "America/Detroit";

test("winter starts are business days from January 4 through January 22", () => {
  assert.equal(lastStartDay, "2027-01-22");
  for (const day of ["2027-01-04", "2027-01-05", "2027-01-11", "2027-01-19", "2027-01-22"])
    assert.ok(isWinterStart(day), day);
  for (const day of ["2026-12-23", "2027-01-01", "2027-01-09", "2027-01-18", "2027-01-25"])
    assert.equal(isWinterStart(day), false, day);
});
test("MLK Day is closed to first emails and follow-ups", () => {
  assert.equal(allowedTime(new Date("2027-01-18T14:00Z"), zone), false);
  assert.equal(sendWindow(new Date("2027-01-18T14:00Z"), zone, "2027-01-18"), "closed");
  assert.equal(businessDay("2027-01-15", 1), "2027-01-19");
  assert.equal(followUpDateForReturn("2027-01-18", "same_day"), "2027-01-19");
  assert.equal(followUpDateForReturn("2027-01-15", "next_business_day"), "2027-01-19");
});
test("every January start can send, and keeps its own follow-up dates", () => {
  for (let n = 4; n <= 22; n++) {
    const day = "2027-01-" + String(n).padStart(2, "0");
    if (!isWinterStart(day)) continue;
    assert.equal(sendWindow(new Date(day + "T14:00Z"), zone, day), "open", day);
    // The December return-date setting never moves a January email 2.
    for (const setting of [undefined, "2027-01-05", "2027-01-29"])
      assert.deepEqual(plannedDates(day, setting), plannedDates(day), day);
  }
  assert.deepEqual(plannedDates("2027-01-04"), ["2027-01-04", "2027-01-11", "2027-01-21"]);
  assert.deepEqual(plannedDates("2027-01-11"), ["2027-01-11", "2027-01-19", "2027-01-28"]);
});
test("pre-Christmas dates and the 50-a-day cap are unchanged", () => {
  assert.deepEqual(plannedDates("2026-12-23"), ["2026-12-23", "2027-01-05", "2027-01-14"]);
  assert.equal(allowedTime(new Date("2027-01-04T14:00Z"), zone), false);
  assert.equal(deliveryPlan("2027-01-11", [], 0, 80).limit, 50);
});

test("an approved January first email passes the delivery check, a holiday one does not", () => {
  const s = { sequence: "seq", mailbox: "box" };
  const check = (start: string, sentDay = start) => {
    const signed = {
      to: "person@example.test",
      from: "sender@example.test",
      zone: "America/Detroit",
      messages: plannedDates(start).map((day) => ({ day, subject: "Subject" })),
    };
    const message = {
      id: "m1",
      emailer_campaign_id: "seq",
      campaign_position: 1,
      status: "scheduled",
      due_at: sentDay + "T14:00:00Z",
    };
    return dispatchMismatch([message], s, signed);
  };
  for (const day of ["2026-12-23", "2027-01-04", "2027-01-05", "2027-01-11", "2027-01-22"])
    assert.equal(check(day), null, day);
  assert.ok(check("2026-12-28"));
  assert.ok(check("2027-01-18"));
  assert.ok(check("2027-01-11", "2027-01-12"));
});
