import test from "node:test";
import assert from "node:assert/strict";
import { lateSubmissionCount, rankingVisibility, readerWorkload, recommendationSummary, redactionCounts, redactionQueue, resetConfirmation, screeningPacketsHidden, screeningStage } from "./screening-stage";

test("stage follows the batch: readers, approve, assign, review, closed", () => {
  assert.equal(screeningStage(undefined), "CHOOSE_READERS");
  assert.equal(screeningStage({ status: "DRAFT", pending: 2, rejected: 0 }), "APPROVE");
  assert.equal(screeningStage({ status: "DRAFT", pending: 0, rejected: 1 }), "APPROVE");
  assert.equal(screeningStage({ status: "DRAFT", pending: 0, rejected: 0 }), "ASSIGN");
  assert.equal(screeningStage({ status: "PUBLISHED", pending: 0, rejected: 0 }), "REVIEW");
  assert.equal(screeningStage({ status: "FROZEN", pending: 0, rejected: 0 }), "CLOSED");
});

test("closing and releasing are separate: only Owners preview, release opens it", () => {
  assert.equal(rankingVisibility({ status: "PUBLISHED", releasedAt: null, isOwner: true }), "NOT_CLOSED");
  assert.equal(rankingVisibility({ status: "FROZEN", releasedAt: null, isOwner: true }), "OWNER_PREVIEW");
  assert.equal(rankingVisibility({ status: "FROZEN", releasedAt: null, isOwner: false }), "WITHHELD");
  assert.equal(rankingVisibility({ status: "FROZEN", releasedAt: "2026-10-17T12:00:00Z", isOwner: false }), "RELEASED");
});

test("unfinished readers sort by outstanding reads, then name; finished readers are separate", () => {
  const { unfinished, finished } = readerWorkload([
    { id: "a", name: "Zed", capacity: 10, assigned: 4, submitted: 3 },
    { id: "b", name: "Amy", capacity: 10, assigned: 4, submitted: 0 },
    { id: "c", name: "Bob", capacity: 10, assigned: 4, submitted: 3 },
    { id: "d", name: "Cat", capacity: 10, assigned: 4, submitted: 4 },
  ], "PUBLISHED");
  assert.deepEqual(unfinished.map((row) => [row.name, row.outstanding]), [["Amy", 4], ["Bob", 1], ["Zed", 1]]);
  assert.deepEqual(finished.map((row) => row.name), ["Cat"]);
  assert.ok(unfinished.every((row) => row.canReassign));
  assert.equal(finished[0].canReassign, false);
});

test("reassign is only offered while review is open and others have room", () => {
  const readers = [
    { id: "a", name: "Amy", capacity: 4, assigned: 4, submitted: 1 },
    { id: "b", name: "Bob", capacity: 5, assigned: 4, submitted: 4 },
  ];
  const open = readerWorkload(readers, "PUBLISHED").unfinished[0];
  assert.equal(open.canReassign, false);
  assert.equal(open.reassignNote, "Other readers have room for 1 more");
  assert.equal(readerWorkload(readers, "FROZEN").unfinished[0].canReassign, false);
  assert.equal(readerWorkload(readers, "FROZEN").unfinished[0].reassignNote, null);
  const alone = readerWorkload([readers[0]], "PUBLISHED").unfinished[0];
  assert.equal(alone.reassignNote, "No other reader in this batch");
});

test("over-capacity readers are flagged", () => {
  const { unfinished } = readerWorkload([{ id: "a", name: "Amy", capacity: 2, assigned: 3, submitted: 0 }], "PUBLISHED");
  assert.equal(unfinished[0].overCapacity, true);
});

test("recommendation counts read in full words, Advance then Hold then Decline", () => {
  assert.equal(recommendationSummary({ DECLINE: 1, ADVANCE: 2 }), "2 Advance \u00b7 1 Decline");
  assert.equal(recommendationSummary({ HOLD: 3 }), "3 Hold");
  assert.equal(recommendationSummary({}), "");
});

test("late submissions count only when the batch is visible", () => {
  assert.equal(lateSubmissionCount({ submittedCount: 10, packetCount: 8, packetsHidden: false }), 2);
  assert.equal(lateSubmissionCount({ submittedCount: 10, packetCount: 0, packetsHidden: true }), 0);
  assert.equal(lateSubmissionCount({ submittedCount: 7, packetCount: 8, packetsHidden: false }), 0);
});

test("the approval queue lists bulk failures first, then sent-back, then pending, and drops approved", () => {
  const queue = redactionQueue([
    { id: "1", code: "APP-01", status: "PENDING" },
    { id: "2", code: "APP-02", status: "REJECTED" },
    { id: "3", code: "APP-03", status: "PENDING" },
    { id: "4", code: "APP-04", status: "APPROVED" },
  ], [{ packetId: "3", code: "APP-03", reason: "name appears in answer 2" }, { packetId: "4", code: "APP-04", reason: "stale" }]);
  assert.deepEqual(queue.map((item) => [item.packet.code, item.failure]), [
    ["APP-03", "name appears in answer 2"],
    ["APP-02", null],
    ["APP-01", null],
  ]);
});

test("packets are hidden from an enrolled reader even before any read is assigned", () => {
  const reviewers = [{ id: "viewer" }, { id: "other" }];
  // A DRAFT reader: the RPC returns no packets and nothing is assigned yet.
  assert.equal(screeningPacketsHidden({ viewerId: "viewer", reviewers, packetCount: 0, assigned: 0 }), true);
  // A non-reader administrator with an empty batch sees an honest empty batch.
  assert.equal(screeningPacketsHidden({ viewerId: "admin", reviewers, packetCount: 0, assigned: 0 }), false);
  assert.equal(screeningPacketsHidden({ viewerId: "admin", reviewers, packetCount: 4, assigned: 0 }), false);
  // Any other suppression (no packets while reads exist) still counts as hidden.
  assert.equal(screeningPacketsHidden({ viewerId: "admin", reviewers, packetCount: 0, assigned: 12 }), true);
});

test("a hidden draft stays at approval instead of looking ready to assign", () => {
  assert.equal(screeningStage({ status: "DRAFT", pending: 0, rejected: 0 }, true), "APPROVE");
  assert.equal(screeningStage({ status: "PUBLISHED", pending: 0, rejected: 0 }, true), "REVIEW");
  // Late count stays silent for the hidden draft the page derives.
  const packetsHidden = screeningPacketsHidden({ viewerId: "viewer", reviewers: [{ id: "viewer" }], packetCount: 0, assigned: 0 });
  assert.equal(lateSubmissionCount({ submittedCount: 9, packetCount: 0, packetsHidden }), 0);
});

const held = (code: string, holders: Array<[string, string]>) => ({ code, assignments: holders.map(([reviewerId, status]) => ({ reviewerId, status })) });

test("reassign is withheld when every other reader already holds the open packets", () => {
  const readers = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), capacity: 10, assigned: 2, submitted: id === "a" ? 0 : 2 }));
  const packets = [
    held("APP-01", [["a", "ASSIGNED"], ["b", "SUBMITTED"], ["c", "SUBMITTED"]]),
    held("APP-02", [["a", "ASSIGNED"], ["b", "SUBMITTED"], ["c", "SUBMITTED"]]),
  ];
  const row = readerWorkload(readers, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 6, packets }).unfinished[0];
  assert.equal(row.canReassign, false);
  assert.equal(row.reassignNote, "Every other reader with room already has APP-01 and 1 more");
});

test("a reader who recused a packet still blocks it, but a free fourth reader keeps reassignment viable", () => {
  const base = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), capacity: 10, assigned: id === "d" ? 0 : 1, submitted: id === "a" ? 0 : id === "d" ? 0 : 1 }));
  const recusedByD = [held("APP-01", [["a", "ASSIGNED"], ["b", "SUBMITTED"], ["c", "SUBMITTED"], ["d", "RECUSED"]])];
  const blocked = readerWorkload(base, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 3, packets: recusedByD }).unfinished[0];
  assert.equal(blocked.canReassign, false);
  const free = [held("APP-01", [["a", "ASSIGNED"], ["b", "SUBMITTED"], ["c", "SUBMITTED"]])];
  const viable = readerWorkload(base, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 3, packets: free }).unfinished[0];
  assert.equal(viable.canReassign, true);
  assert.equal(viable.reassignNote, null);
});

test("with packets hidden, a minimum batch is blocked only when every read belongs to an active reader", () => {
  const readers = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), capacity: 10, assigned: 2, submitted: id === "a" ? 0 : 2 }));
  const minimum = readerWorkload(readers, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 6 }).unfinished[0];
  assert.equal(minimum.canReassign, false);
  assert.equal(minimum.reassignNote, "Every other reader already has these applications");
  // A reader reassigned away earlier still holds submitted reads, so an active
  // reader may be free on some packet: not certain, keep it offered.
  const afterReassign = readerWorkload(readers, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 8 }).unfinished[0];
  assert.equal(afterReassign.canReassign, true);
  const four = [...readers, { id: "d", name: "D", capacity: 10, assigned: 0, submitted: 0 }];
  assert.equal(readerWorkload(four, "PUBLISHED", { reviewsPerApplication: 3, totalAssigned: 6 }).unfinished[0].canReassign, true);
});

test("queue sub-counts are disjoint and a saved edit retires the stale failure", () => {
  const packets = [
    { id: "1", code: "APP-01", status: "PENDING" as const },
    { id: "2", code: "APP-02", status: "REJECTED" as const },
    { id: "3", code: "APP-03", status: "PENDING" as const },
    { id: "5", code: "APP-05", status: "REJECTED" as const },
  ];
  const failures = [{ packetId: "3", code: "APP-03", reason: "name appears" }, { packetId: "5", code: "APP-05", reason: "name appears" }];
  const queue = redactionQueue(packets, failures);
  // APP-05 was sent back after the bulk run: it reads as sent back, not failed.
  assert.deepEqual(queue.map((item) => [item.packet.code, item.failure]), [["APP-03", "name appears"], ["APP-02", null], ["APP-05", null], ["APP-01", null]]);
  assert.deepEqual(redactionCounts(queue), { failed: 1, sentBack: 2, pending: 1 });
  const edited = redactionQueue(packets, failures, new Set(["3"]));
  assert.deepEqual(edited.map((item) => [item.packet.code, item.failure, item.edited]).slice(0, 1), [["APP-03", null, true]]);
  assert.deepEqual(redactionCounts(edited), { failed: 0, sentBack: 2, pending: 2 });
});

test("reset confirmation names the assigned work and saved drafts lost from an open review", () => {
  assert.match(resetConfirmation({ status: "PUBLISHED", assigned: 12 }), /the 12 assigned reads and any review drafts readers have saved are deleted/);
  assert.doesNotMatch(resetConfirmation({ status: "DRAFT", assigned: 0 }), /drafts/);
});
