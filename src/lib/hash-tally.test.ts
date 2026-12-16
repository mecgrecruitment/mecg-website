import test from "node:test";
import assert from "node:assert/strict";
import { canVoteInStage, currentHashStage, hashOutcome, hashYesPercent, readRoomTally, revealedHashOutcome } from "./hash-tally.ts";

test("a tally below quorum is pending no matter how the votes lean", () => {
  assert.equal(hashOutcome(5, 4, 0, 4), "PENDING");
  assert.equal(hashOutcome(5, 0, 4, 4), "PENDING");
  assert.equal(hashOutcome(1, 0, 0, 0), "PENDING");
});

test("a tally exactly at quorum counts", () => {
  assert.equal(hashOutcome(5, 3, 2, 5), "OFFER");
  assert.equal(hashOutcome(5, 2, 3, 5), "REJECT");
});

test("the displayed Yes share never rounds an unsuccessful vote up to 60%", () => {
  assert.equal(hashYesPercent(0, 0), 0);
  assert.equal(hashYesPercent(14, 22), 63.6);
  assert.equal(hashYesPercent(5999, 10000), 59.9);
  assert.equal(hashYesPercent(3, 5), 60);
});

test("a pass is 60% yes of everyone who voted; a tie is nowhere near", () => {
  assert.equal(hashOutcome(4, 2, 2, 4), "REJECT");
  assert.equal(hashOutcome(5, 3, 2, 5), "OFFER");
  assert.equal(hashOutcome(5, 6, 4, 10), "OFFER");
  assert.equal(hashOutcome(5, 5, 5, 10), "REJECT");
});

test("unsure counts toward quorum and against the yes share", () => {
  assert.equal(hashOutcome(5, 14, 3, 18), "OFFER");
  assert.equal(hashOutcome(5, 3, 2, 10), "REJECT");
  assert.equal(hashOutcome(5, 6, 0, 10), "OFFER");
});

test("an all-unsure tally at quorum rejects", () => {
  assert.equal(hashOutcome(5, 0, 0, 5), "REJECT");
});

test("decision lock means the final vote, and stale stage fields never reopen closed cycles", () => {
  assert.equal(currentHashStage({ hash_stage: "SPEED_DATING", status: "IN_PROCESS" }), "SPEED_DATING");
  assert.equal(currentHashStage({ hash_stage: null, status: "DECISION_LOCK" }), "FINAL");
  assert.equal(currentHashStage({ hash_stage: "GROUP_CASE", status: "DECISION_LOCK" }), "FINAL");
  assert.equal(currentHashStage({ hash_stage: null, status: "IN_PROCESS" }), null);
  assert.equal(currentHashStage({ hash_stage: "APPLICATION", status: "OPEN" }), "APPLICATION");
  for (const status of ["DRAFT", "CLOSED", "ARCHIVED"]) {
    assert.equal(currentHashStage({ hash_stage: "SPEED_DATING", status }), null);
  }
});

test("a seal confirms turnout only and does not imply a decision", () => {
  const sealed = { applicationId: "one", yes: 0, unsure: 0, no: 0, total: 5, quorum: 4, outcome: "SEALED" };
  assert.deepEqual(readRoomTally({ ...sealed, extra: "not for the projector" }), sealed);
  assert.equal(revealedHashOutcome(sealed), "PENDING");
  assert.equal(readRoomTally({ ...sealed, total: 3 }), null);
  for (const outcome of ["WAITING", "BLIND", "SEALED"]) {
    for (const direction of ["yes", "no", "unsure"]) assert.equal(readRoomTally({ ...sealed, outcome, [direction]: 1 }), null);
  }
  assert.equal(readRoomTally({ ...sealed, outcome: "WAITING" }), null);
  assert.ok(readRoomTally({ ...sealed, outcome: "WAITING", total: 0 }));
  assert.ok(readRoomTally({ ...sealed, outcome: "BLIND", total: 1 }));
});

test("a reveal confirms the complete tally and the exact threshold before displaying it", () => {
  const result = { applicationId: "one", yes: 3, unsure: 2, no: 0, total: 5, quorum: 4, outcome: "OFFER" };
  assert.deepEqual(readRoomTally(result), result);
  assert.ok(readRoomTally({ ...result, yes: 2, unsure: 3, outcome: "REJECT" }));
  for (const invalid of [null, {}, { ...result, total: 6 }, { ...result, total: 5.5 }, { ...result, quorum: 0 },
    { ...result, quorum: 6 }, { ...result, outcome: "REJECT" }, { ...result, no: -1, unsure: 3 },
    { ...result, yes: "3" }, { ...result, applicationId: "" }, { ...result, outcome: "invalid" }]) {
    assert.equal(readRoomTally(invalid), null);
  }
});

test("the application hash is a board and committee vote; later stages open to every member", () => {
  assert.equal(canVoteInStage("MEMBER", "APPLICATION"), false);
  assert.equal(canVoteInStage("RECRUITMENT_COMMITTEE", "APPLICATION"), true);
  assert.equal(canVoteInStage("MEMBER", "SPEED_DATING"), true);
});
