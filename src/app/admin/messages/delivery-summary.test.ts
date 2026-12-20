import assert from "node:assert/strict";
import test from "node:test";
import { deliveryBacklog, deliveryGuidance, deliveryQueue, messagePage, parseDeliverySummary } from "./delivery-summary";
import { confirmedMessageReceipt, parseMessageReview, parseSendHistory } from "@/lib/message-contract";

const now = "2026-12-19T10:00:00Z";
const summary = {
  checkedAt: now, pending: 3, processing: 1, sent: 4, failed: 1, held: 1, due: 2, oldestDueAt: now,
  worker: { startedAt: now, finishedAt: now, lastSuccessAt: now, outcome: "SUCCESS" },
};

test("worker status and queue counts must describe consistent states", () => {
  assert.deepEqual(parseDeliverySummary(summary), summary);
  assert.ok(parseDeliverySummary({ ...summary, worker: null }));
  assert.ok(parseDeliverySummary({ ...summary, worker: { ...summary.worker, outcome: "INTERRUPTED", finishedAt: null } }));
  for (const change of [{ due: 8 }, { sent: -1 }, { pending: 2.3 }, { held: 2 }, { oldestDueAt: null },
    { worker: {} }, { worker: { ...summary.worker, lastSuccessAt: null } }, { due: 0 }, { checkedAt: "bad" }]) {
    assert.equal(parseDeliverySummary({ ...summary, ...change }), null);
  }
});

test("failed emails get first priority with explicit filters and bounded pages", () => {
  assert.equal(deliveryQueue(undefined, parseDeliverySummary(summary)), "failed");
  assert.equal(deliveryQueue("all", parseDeliverySummary(summary)), "all");
  assert.equal(deliveryQueue("due", null), "all");
  assert.equal(deliveryQueue("constructor", null), "all");
  assert.equal(messagePage("02"), 1);
  assert.equal(messagePage("2"), 2);
  assert.equal(messagePage("10000000000"), 1);
});

test("a bulk acknowledgement must match the exact review, cycle and total", () => {
  const review = parseMessageReview({
    reviewId: "00000000-0000-4000-8000-000000000001", snapshot: "a".repeat(64),
    recipients: [{ name: "Test", email: "synthetic@example.invalid", status: "SUBMITTED" }],
  });
  assert.ok(review);
  const response = { reviewId: review.reviewId, receipt: { cycleId: "cycle", total: 1, recorded: 1, accepted: 1 } };
  assert.deepEqual(confirmedMessageReceipt(response, "cycle", review), response.receipt);
  for (const change of [{ total: 2 }, { accepted: 2 }, { recorded: 0 }, { cycleId: "different" }]) {
    assert.equal(confirmedMessageReceipt({ ...response, receipt: { ...response.receipt, ...change } }, "cycle", review), null);
  }
  assert.equal(confirmedMessageReceipt({ ...response, reviewId: "other" }, "cycle", review), null);
});

test("reload history preserves incomplete outcomes and rejects unrelated or malformed receipts", () => {
  const id = "a9c01d4c-268f-4e61-af00-8f667d4cb982";
  const result = { cycleId: "fall", total: 101, recorded: 100, accepted: 98 };
  const row = { mutation_key: "message:" + id, created_at: now, result };
  assert.deepEqual(parseSendHistory([row], "fall"), [{ id, startedAt: now, ...result }]);
  assert.deepEqual(parseSendHistory([], "fall"), []);
  assert.equal(parseSendHistory([row], "other"), null);
  assert.equal(parseSendHistory([{ ...row, mutation_key: id }], "fall"), null);
  assert.equal(parseSendHistory([{ ...row, result: { ...result, accepted: 101 } }], "fall"), null);
});

test("a previous successful run does not hide a backlog or an expired daily interval", () => {
  const valid = parseDeliverySummary(summary);
  assert.ok(valid);
  assert.equal(deliveryBacklog(valid), null);
  assert.match(deliveryBacklog({ ...valid, due: 26, pending: 26 }) ?? "", /25 across all cycles/);
  assert.match(deliveryBacklog({ ...valid, checkedAt: "2026-12-20T10:01:00Z" }) ?? "", /over a day ago/);
  assert.match(deliveryBacklog({ ...valid, oldestDueAt: "2026-12-17T10:00:00Z" }) ?? "", /due for over a day/);
  assert.equal(deliveryBacklog({ ...valid, due: 0, worker: null, oldestDueAt: null }), null);
  assert.equal(parseDeliverySummary({ ...valid, checkedAt: "2026-12-19T09:00:00Z" }), null);
  assert.match(deliveryGuidance("SOURCE_UNAVAILABLE", false, 1), /original record/);
});
