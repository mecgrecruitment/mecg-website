import assert from "node:assert/strict";
import test from "node:test";
import { assessProductionCutover } from "./verify-production-cutover.mjs";

const local = ["20261218000000", "20261218010000", "20261218020000"];
const snapshot = { versions: local.slice(0, 1), OPEN: 0, IN_PROCESS: 0, DECISION_LOCK: 0, processing_notifications: 0 };

test("the preflight lists pending versions only for a clean production prefix", () => {
  assert.deepEqual(assessProductionCutover(local, snapshot), { issues: [], pending: local.slice(1), rehearsedOrder: false });
  assert.deepEqual(assessProductionCutover(local, { ...snapshot, versions: local }), { issues: [], pending: [], rehearsedOrder: false });
});

test("the preflight refuses missing, newer, or unrelated production versions", () => {
  for (const versions of [
    local.slice(1),
    [local[0], local[2]],
    [...local, "20261218030000"],
    [local[0], "20261218015000"],
  ]) {
    const { issues, pending } = assessProductionCutover(local, { ...snapshot, versions });
    assert.equal(pending, null);
    assert.match(issues[0], /not an exact prefix/);
  }
});

test("the preflight identifies production-only versions without calling them pending", () => {
  const { issues, pending } = assessProductionCutover(local, { ...snapshot, versions: [local[0], "20261218120000"] });
  assert.equal(pending, null);
  assert.equal(issues[1], "Production-only migration version(s): 20261218120000.");
  assert.equal(issues[2], "2 unapplied release migration(s) precede the latest production version.");
});

test("the preflight refuses earlier unapplied migrations even when all production versions are in the release", () => {
  const { issues, pending } = assessProductionCutover(local, { ...snapshot, versions: [local[0], local[2]] });
  assert.equal(pending, null);
  assert.equal(issues[1], "1 unapplied release migration(s) precede the latest production version.");
});

test("the exact rehearsed ledger reports its pending migrations without clearing recruitment or mail blocks", () => {
  const rehearsedVersions = [local[0], local[2]];
  assert.deepEqual(assessProductionCutover(local, { ...snapshot, versions: rehearsedVersions }, { rehearsedVersions }), {
    issues: [], pending: [local[1]], rehearsedOrder: true,
  });
  const active = assessProductionCutover(local, {
    ...snapshot, versions: rehearsedVersions, OPEN: 1, processing_notifications: 1,
  }, { rehearsedVersions });
  assert.equal(active.rehearsedOrder, true);
  assert.equal(active.issues.length, 2);
});

test("the rehearsal does not authorize an additional or missing production migration", () => {
  const version = "20261218030000";
  const candidate = [...local, version];
  const rehearsedVersions = [local[0], version];
  for (const versions of [[local[0]], [local[0], local[2], version], [local[2], version], [local[0], "20261218040000"]]) {
    const result = assessProductionCutover(candidate, { ...snapshot, versions }, { rehearsedVersions });
    assert.equal(result.rehearsedOrder, false);
    assert.equal(result.pending, null);
    assert.match(result.issues[0], /differs from the exact rehearsed order/);
  }
});

test("all active recruitment states and in-flight legacy mail block promotion together", () => {
  const { issues, pending } = assessProductionCutover(local, {
    ...snapshot, OPEN: 1, IN_PROCESS: 1, DECISION_LOCK: 1, processing_notifications: 2,
  });
  assert.deepEqual(pending, local.slice(1));
  assert.deepEqual(issues, [
    "Production has 1 cycle(s) in OPEN.",
    "Production has 1 cycle(s) in IN_PROCESS.",
    "Production has 1 cycle(s) in DECISION_LOCK.",
    "The legacy outbox has 2 notification(s) in PROCESSING.",
  ]);
});

test("missing counts and malformed ledgers fail closed", () => {
  for (const state of [null, {}, { ...snapshot, OPEN: -1 }, { ...snapshot, versions: [] }, { ...snapshot, versions: [local[0], local[0]] }]) {
    assert.throws(() => assessProductionCutover(local, state), /could not verify/);
  }
  assert.throws(() => assessProductionCutover([undefined], snapshot), /could not verify/);
});
