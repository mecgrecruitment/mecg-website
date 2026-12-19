import assert from "node:assert/strict";
import test from "node:test";
import { readHashBoard, readVotedApplicationIds } from "./hash-board.ts";

test("the board answer is read into counts and per-applicant maps, nothing else", () => {
  const board = readHashBoard({
    panelOnly: false,
    activeMembersByRole: { PANEL: 3, OWNER: 1, MEMBER: "many" },
    readiness: { a1: true, a2: false, a3: "yes" },
    recusalCounts: { a1: 2, a2: 0, a3: "x" },
    impressionCounts: { a1: 3, a2: 0.25, a3: "x" },
    name: "must be ignored",
  });
  assert.equal(board.panelOnly, false);
  assert.deepEqual(board.activeMembersByRole, { PANEL: 3, OWNER: 1 });
  assert.deepEqual([...board.readiness], [["a1", true], ["a2", false]]);
  assert.deepEqual([...board.recusalCounts], [["a1", 2]]);
  assert.deepEqual([...board.impressionCounts], [["a1", 3]]);
  assert.ok(!("name" in board));
});

test("a malformed answer can only show less", () => {
  for (const value of [null, undefined, "x", [], 5, { readiness: [], recusalCounts: "no" }]) {
    const board = readHashBoard(value);
    assert.equal(board.panelOnly, false);
    assert.equal(board.readiness.size + board.recusalCounts.size + Object.keys(board.activeMembersByRole).length, 0);
  }
  assert.equal(readHashBoard({ panelOnly: "true" }).panelOnly, false);
});

test("voted application ids keep strings only", () => {
  assert.deepEqual(readVotedApplicationIds({ votedApplicationIds: ["a1", 2, null, "a3"] }), ["a1", "a3"]);
  assert.deepEqual(readVotedApplicationIds(null), []);
  assert.deepEqual(readVotedApplicationIds({ votedApplicationIds: "a1" }), []);
});
