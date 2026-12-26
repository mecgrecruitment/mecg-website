import assert from "node:assert/strict";
import test from "node:test";
import { applicationWindow, cycleChecks, questionAccess } from "./cycle-review";
import { readCycleSnapshot } from "@/lib/cycle-settings";
import { validCycleReceipt } from "./cycle-request";
import { parseQuestions } from "./questions";

const now = Date.parse("2026-10-21T16:00:00Z");
const open = { status: "OPEN", opens_at: "2026-10-21T15:00:00Z", closes_at: "2026-10-21T17:00:00Z" };

test("application access includes the opening and closing instants, and respects cycle state", () => {
  for (const at of [Date.parse(open.opens_at), now, Date.parse(open.closes_at)]) {
    assert.equal(applicationWindow(open, at).accepts, true);
  }
  for (const at of [Date.parse(open.opens_at) - 1, Date.parse(open.closes_at) + 1]) {
    assert.equal(applicationWindow(open, at).accepts, false);
  }
  for (const status of ["DRAFT", "IN_PROCESS", "DECISION_LOCK", "CLOSED", "ARCHIVED"]) {
    assert.equal(applicationWindow({ ...open, status }, now).accepts, false);
  }
  assert.equal(applicationWindow({ ...open, opens_at: null, closes_at: null }, now).accepts, true);
  assert.equal(applicationWindow({ ...open, closes_at: "broken" }, now).accepts, false);
});

test("an unavailable count never unlocks questions or reports empty rounds, access or mail", () => {
  assert.equal(questionAccess(0, false), "editable");
  assert.equal(questionAccess(1, false), "frozen");
  for (const count of [null, -1, 1.1]) assert.equal(questionAccess(count, false), "unknown");
  const checks = cycleChecks({
    cycle: open, now, questionCount: null, questionState: questionAccess(0, true),
    rounds: null, grants: null, delivery: null,
  });
  assert.deepEqual(checks.slice(1).map((check) => check.state), Array(4).fill("unknown"));
});

test("only unfinished rounds need attention before decision lock", () => {
  for (const status of ["FROZEN", "FINALIZED", "OPEN", "DRAFT"]) {
    const checks = cycleChecks({
      cycle: { ...open, status: "IN_PROCESS" }, now, questionCount: 0, questionState: "editable",
      rounds: [{ id: "r", name: "Case", kind: "GROUP_CASE", status, total: 0, submitted: 0, open: 0 }],
      grants: 0, delivery: null,
    });
    assert.equal(checks[2].state, ["FROZEN", "FINALIZED"].includes(status) ? "info" : "review");
  }
});

test("an edit needs the requested action, cycle and stage in its receipt", () => {
  const change = { action: "SET_CYCLE_STATUS", status: "OPEN", expectedRevision: "a".repeat(64) } as const;
  const saved = { ok: true, cycleId: "fall", ...change, previousRevision: change.expectedRevision, revision: "b".repeat(64) };
  assert.ok(validCycleReceipt(saved, "fall", change));
  for (const value of [null, { ok: true }, { ...saved, status: "DRAFT" }, { ...saved, previousRevision: saved.revision },
    { ...saved, revision: change.expectedRevision }, { ...saved, revision: "missing" },
    { ...saved, action: "SET_CYCLE_WINDOW" }, { ...saved, cycleId: "winter" }, { ...saved, ok: false }]) {
    assert.equal(validCycleReceipt(value, "fall", change), false);
  }
});

test("a corrupt question set cannot be mistaken for an empty or editable intake", () => {
  const prompt = { key: "year", prompt: "Year?", required: false, inputType: "select", options: ["A", "B"], maxWords: null };
  assert.deepEqual(parseQuestions([]), []);
  assert.deepEqual(parseQuestions([prompt]), [prompt]);
  for (const invalid of [null, [prompt, prompt], ...[
    { required: "true" }, { key: "Invalid" }, { key: "a".repeat(81) }, { prompt: " " },
    { options: ["A", " A "] }, { options: [] }, { maxWords: 0 }, { maxWords: 2001 },
  ].map((bad) => [{ ...prompt, ...bad }])]) {
    assert.equal(parseQuestions(invalid), null);
  }
});

test("only a coherent settings snapshot can unlock a cycle editor", () => {
  const cycle = { id: "fall", status: "DRAFT" };
  const snapshot = { cycleId: "fall", status: "DRAFT", opensAt: null, closesAt: "2026-09-12T17:00:00.000001+00:00",
    questions: [], windowRevision: "1".repeat(64), questionsRevision: "2".repeat(64), phaseRevision: "3".repeat(64) };
  assert.ok(readCycleSnapshot(snapshot, cycle));
  for (const extra of [{ cycleId: "other" }, { status: "OPEN" }, { opensAt: "bad" }, { questions: null },
    { windowRevision: "" }, { phaseRevision: "a" }, { questionsRevision: undefined }]) {
    assert.equal(readCycleSnapshot({ ...snapshot, ...extra }, cycle), null);
  }
});
