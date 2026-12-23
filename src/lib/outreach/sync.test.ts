import test from "node:test";
import assert from "node:assert/strict";
import { leaseMinutes, pump } from "./sync.ts";
import { deadlineFor } from "./cron-route.ts";

test("draining stops claiming jobs at the deadline", async () => {
  let clock = 0;
  const claimed: number[] = [];
  let next = 0;
  const handled = await pump(
    async () => (next < 100 ? next++ : null),
    async (job) => {
      claimed.push(job);
      clock += 15_000; // each Apollo job takes 15 s
      return true;
    },
    100,
    () => clock,
    deadlineFor(0, 60),
  );
  // 40 s of budget: jobs start at 0, 15 and 30 s; the fourth would start at 45 s.
  assert.deepEqual(claimed, [0, 1, 2]);
  assert.equal(handled, 3);
});

test("no deadline drains to the limit, and a passed deadline claims nothing", async () => {
  let next = 0;
  const claim = async () => next++;
  assert.equal(await pump(claim, async () => true, 5, () => 0), 5);
  let claims = 0;
  const none = await pump(
    async () => ++claims,
    async () => true,
    5,
    () => 100,
    50,
  );
  assert.equal(none, 0);
  assert.equal(claims, 0);
});

test("a job lease outlives any function and expires well inside 30 minutes", () => {
  assert.ok(leaseMinutes * 60 > 300);
  assert.ok(leaseMinutes < 30);
});
