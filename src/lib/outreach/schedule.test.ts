import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedTime,
  approvedBefore,
  dayCapacity,
  deliveryPlan,
  enrollWindow,
  planningDay,
  roomMessage,
} from "./schedule.ts";
import { planFor } from "./plan.ts";
import { dispatchMismatch } from "./events.ts";

const zone = "America/Detroit";

test("an approval never sends the day it was made, in Eastern time", () => {
  assert.equal(approvedBefore("2027-03-02T09:00:00Z", "2027-03-02"), false); // 4 am, before the plan
  assert.equal(approvedBefore("2027-03-02T20:00:00Z", "2027-03-03"), true);
  assert.equal(approvedBefore("2027-03-03T03:30:00Z", "2027-03-03"), true); // 10:30 pm on the 2nd
  // Approved over a weekend, sent Monday.
  assert.equal(approvedBefore("2027-03-06T15:00:00Z", planningDay(new Date("2027-03-08T10:00Z"))), true);
});
test("holidays are a list, not constants, and close the whole day", () => {
  const holidays = ["2027-01-18"];
  assert.equal(allowedTime(new Date("2027-01-18T14:00Z"), zone, holidays), false);
  assert.equal(allowedTime(new Date("2027-01-18T14:00Z"), zone, []), true);
  assert.equal(allowedTime(new Date("2027-01-18T14:00Z"), zone), false, "MLK Day is closed by default.");
  assert.equal(planningDay(new Date("2027-01-18T10:00Z"), holidays), "2027-01-19");
  assert.equal(planningDay(new Date("2027-01-16T10:00Z"), []), "2027-01-18");
  assert.equal(planningDay(new Date("2027-01-16T10:00Z")), "2027-01-19");
});
test("enrollment waits for the local morning and gives up at 10:30", () => {
  const la = "America/Los_Angeles";
  assert.equal(enrollWindow(new Date("2027-03-02T13:30Z"), zone, "2027-03-02"), "open");
  assert.equal(enrollWindow(new Date("2027-03-02T13:30Z"), la, "2027-03-02"), "wait");
  assert.equal(enrollWindow(new Date("2027-03-02T16:30Z"), la, "2027-03-02"), "open");
  assert.equal(enrollWindow(new Date("2027-03-02T15:45Z"), zone, "2027-03-02"), "closed");
  assert.equal(enrollWindow(new Date("2027-03-03T13:30Z"), zone, "2027-03-02"), "closed");
  assert.equal(enrollWindow(new Date("2027-03-01T13:30Z"), zone, "2027-03-02"), "wait");
});
test("daily capacity is 50 minus scheduled traffic minus emails already planned", () => {
  const day = "2027-03-08";
  const earlier = Array.from({ length: 40 }, (_, i) => ({ id: "old-" + i, day }));
  assert.equal(dayCapacity(day, earlier, 3).remaining, 7);
  assert.equal(deliveryPlan(day, earlier, 3).available, 7);
  // Last week's companies take nothing: there are no follow-ups.
  assert.equal(deliveryPlan("2027-03-15", earlier).available, 50);
  assert.equal(deliveryPlan(day, [], 0, 80).limit, 50);
});
test("the plan picks the highest scores, and a second run the same day adds nothing", () => {
  const day = "2027-03-08";
  const candidates = Array.from({ length: 12 }, (_, i) => ({
    id: "c" + i,
    approval: "a" + i,
    score: i,
    rank: null,
    name: "Company " + i,
  }));
  const committed = Array.from({ length: 45 }, (_, i) => ({ id: "old-" + i, day }));
  const first = planFor({ day, candidates, queued: new Set(), committed, other: 0, limit: 50 });
  assert.equal(first.capacity, 5);
  assert.deepEqual(
    first.chosen.map((c) => c.id),
    ["c11", "c10", "c9", "c8", "c7"],
  );
  const after = [...committed, ...first.chosen.map((c) => ({ id: c.approval, day }))];
  const second = planFor({
    day,
    candidates,
    queued: new Set(first.chosen.map((c) => c.approval)),
    committed: after,
    other: 0,
    limit: 50,
  });
  assert.equal(second.capacity, 0);
  assert.deepEqual(second.chosen, []);
});
test("a sent email passes the delivery check on or after its planned day", () => {
  const s = { sequence: "seq", mailbox: "box" };
  const signed = { to: "person@example.test", from: "sender@example.test", zone, messages: [{ subject: "S" }] };
  const check = (planned: string, sentDay: string, holidays: string[] = []) =>
    dispatchMismatch(
      [{ id: "m1", emailer_campaign_id: "seq", campaign_position: 1, status: "scheduled", due_at: sentDay + "T14:00:00Z" }],
      s,
      signed,
      planned,
      holidays,
    );
  assert.equal(check("2027-03-02", "2027-03-02"), null);
  // The daily cap may push it a day later, never earlier.
  assert.equal(check("2027-03-02", "2027-03-03"), null);
  assert.ok(check("2027-03-02", "2027-03-01"));
  assert.ok(check("2027-03-05", "2027-03-06"));
  assert.ok(check("2027-01-18", "2027-01-18", ["2027-01-18"]));
});
test("the page says why waiting companies aren't going out, and that they aren't dropped", () => {
  const day = "2027-01-12";
  const later = " Waiting companies move to the next business day.";
  const none = "No automatic emails today. Hand-sent emails are using all 50." + later;
  assert.equal(roomMessage(deliveryPlan(day, [], 50), 8, day), none);
  assert.equal(roomMessage(deliveryPlan(day, [], 60), 8, day), none);
  assert.equal(roomMessage(deliveryPlan(day, [], 35), 40, day), "Room for 15 automatic emails today. 35 are kept for hand-sent ones." + later);
  assert.match(roomMessage(deliveryPlan(day, [], 35), 40, "2027-01-10"), /on 2027-01-12/);
  // After the morning plan the day's own emails count, so the message stays true.
  const planned = Array.from({ length: 15 }, (_, i) => ({ id: "a" + i, day, queued: true }));
  assert.match(roomMessage(deliveryPlan(day, planned, 35), 25, day), /^Room for 15/);
  assert.equal(roomMessage(deliveryPlan(day, planned, 35), 0, day), "");
  assert.equal(roomMessage(deliveryPlan(day, [], 35), 15, day), "", "Everyone fits.");
  assert.equal(roomMessage(deliveryPlan(day, [], 0), 60, day), "", "Not caused by hand emails.");
});
