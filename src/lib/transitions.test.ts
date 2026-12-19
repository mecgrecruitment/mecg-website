import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  blockerHref,
  canTransition,
  nextStates,
  parseReadiness,
  parseTransitionRows,
  stoppingBlockers,
  type TransitionRow,
} from "./transitions.ts";
import { cycleTransition, roundTransition } from "./kernel/registry.ts";

// The hints under test are the rows the migration actually seeds, so this fails if the
// seed and the UI helpers ever disagree about the shape of a row.
function seededRows(): TransitionRow[] {
  const sql = readFileSync(new URL("../../supabase/migrations/20261218140000_state_transitions.sql", import.meta.url), "utf8");
  const rows: TransitionRow[] = [];
  for (const match of sql.matchAll(/\('(cycle|round)', '(\w+)',\s+'(\w+)',\s+'(\w+)',\s+(null|'\w+')\)/g)) {
    rows.push({ machine: match[1] as "cycle" | "round", from: match[2], to: match[3], capability: match[4], readinessCheck: match[5] === "null" ? null : match[5].slice(1, -1) });
  }
  return rows;
}

test("the seeded table has ten moves, five per machine, forming one chain each", () => {
  const rows = seededRows();
  assert.equal(rows.length, 10);
  assert.deepEqual(nextStates(rows, "cycle", "DRAFT"), ["OPEN"]);
  assert.deepEqual(nextStates(rows, "cycle", "CLOSED"), ["ARCHIVED"]);
  assert.deepEqual(nextStates(rows, "cycle", "ARCHIVED"), []);
  assert.deepEqual(nextStates(rows, "round", "ACTIVE"), ["FROZEN"]);
  assert.deepEqual(nextStates(rows, "round", "FINALIZED"), ["ARCHIVED"]);
});

test("cycle transitions move forward one state and allow idempotent writes", () => {
  const rows = seededRows();
  assert.equal(canTransition(rows, "cycle", "DRAFT", "OPEN"), true);
  assert.equal(canTransition(rows, "cycle", "OPEN", "OPEN"), true);
  assert.equal(canTransition(rows, "cycle", "OPEN", "CLOSED"), false);
  assert.equal(canTransition(rows, "cycle", "CLOSED", "OPEN"), false);
});

test("round transitions cannot skip or reopen states, and a finalized round can be archived", () => {
  const rows = seededRows();
  assert.equal(canTransition(rows, "round", "PUBLISHED", "ACTIVE"), true);
  assert.equal(canTransition(rows, "round", "ACTIVE", "FINALIZED"), false);
  assert.equal(canTransition(rows, "round", "FROZEN", "ACTIVE"), false);
  assert.equal(canTransition(rows, "round", "FINALIZED", "ARCHIVED"), true);
  assert.equal(canTransition(rows, "round", "ARCHIVED", "FINALIZED"), false);
  assert.equal(canTransition(rows, "round", "ARCHIVED", "ARCHIVED"), true);
});

test("archiving is the one move that needs the Owner capability and an export", () => {
  const archive = seededRows().find((row) => row.machine === "cycle" && row.to === "ARCHIVED");
  assert.deepEqual(archive, { machine: "cycle", from: "CLOSED", to: "ARCHIVED", capability: "MANAGE_MEMBERSHIPS", readinessCheck: "export_since_close" });
  assert.equal(seededRows().filter((row) => row.capability !== "MANAGE_CYCLE").length, 1);
});

test("without hints every other status is offered and the server decides", () => {
  assert.deepEqual(nextStates(null, "round", "DRAFT"), ["PUBLISHED", "ACTIVE", "FROZEN", "FINALIZED", "ARCHIVED"]);
  assert.equal(canTransition(undefined, "cycle", "DRAFT", "CLOSED"), true);
});

test("the database's screening machine is skipped, never offered and never a parse failure", () => {
  const rows = parseTransitionRows([
    { machine: "round", from_state: "DRAFT", to_state: "PUBLISHED", capability: "MANAGE_CYCLE", readiness_check: null },
    { machine: "screening_round", from_state: "FROZEN", to_state: "PUBLISHED", capability: "SCREENING_ADMINISTRATION", readiness_check: null },
  ]);
  assert.deepEqual(rows, [{ machine: "round", from: "DRAFT", to: "PUBLISHED", capability: "MANAGE_CYCLE", readinessCheck: null }]);
  assert.deepEqual(nextStates(rows, "round", "FROZEN"), []);
});

test("table rows are parsed strictly", () => {
  assert.equal(parseTransitionRows(null), null);
  assert.equal(parseTransitionRows([]), null);
  assert.equal(parseTransitionRows([{ machine: "case", from_state: "A", to_state: "B", capability: "X" }]), null);
  assert.deepEqual(parseTransitionRows([{ machine: "round", from_state: "DRAFT", to_state: "PUBLISHED", capability: "MANAGE_CYCLE", readiness_check: null }]),
    [{ machine: "round", from: "DRAFT", to: "PUBLISHED", capability: "MANAGE_CYCLE", readinessCheck: null }]);
});

const blocker = { code: "INCOMPLETE_COVERAGE", message: "3 applicants still need two valid independent evaluations.", severity: "blocker", overridable: true, fix: "round.coverage", fixId: "r1", count: 3 };

test("readiness is parsed strictly and warnings never stop a move", () => {
  const value = { from: "ACTIVE", to: "FROZEN", legal: true, ready: false, canOverride: true, blockers: [blocker, { ...blocker, code: "FEW", severity: "warning", overridable: false }] };
  const parsed = parseReadiness(value);
  assert.equal(parsed?.canOverride, true);
  assert.deepEqual(stoppingBlockers(parsed!.blockers).map((item) => item.code), ["INCOMPLETE_COVERAGE"]);
  assert.equal(parseReadiness({ ...value, blockers: "none" }), null);
  assert.equal(parseReadiness({ ...value, blockers: [{ ...blocker, severity: "info" }] }), null);
  assert.equal(parseReadiness(null), null);
  assert.equal(parseReadiness({ ...value, canOverride: "yes" })?.canOverride, false);
});

test("each blocker links to where it is fixed, scoped to the cycle", () => {
  assert.equal(blockerHref({ fix: "round.coverage", fixId: "r 1" }, "c1"), "/admin/rounds/r%201");
  assert.equal(blockerHref({ fix: "settings.window", fixId: null }, "c1"), "/admin/settings?cycleId=c1");
  assert.equal(blockerHref({ fix: "settings.questions", fixId: null }, "c1"), "/admin/settings?cycleId=c1");
  assert.equal(blockerHref({ fix: "rounds", fixId: null }, "c1"), "/admin/rounds?cycleId=c1");
  assert.equal(blockerHref({ fix: "people", fixId: null }, "c1"), "/admin/people?cycleId=c1");
  assert.equal(blockerHref({ fix: "records.export", fixId: null }, "c1"), "/admin/records?cycleId=c1");
  assert.equal(blockerHref({ fix: null, fixId: null }, "c1"), null);
  assert.equal(blockerHref({ fix: "somewhere.new", fixId: null }, "c1"), null);
});

test("the cycle.transition command validates input and never takes a cycle from the request", () => {
  const ok = cycleTransition.input({ cycleId: "c1", to: "OPEN", expectedStatus: "DRAFT" });
  assert.deepEqual(ok, { ok: true, value: { id: "c1", to: "OPEN", expectedStatus: "DRAFT", overrideReason: null } });
  assert.deepEqual(cycleTransition.args?.((ok as { ok: true; value: never }).value), { p_cycle_id: "c1", p_to: "OPEN", p_expected_status: "DRAFT", p_override_reason: null });
  assert.equal(cycleTransition.input({ roundId: "r1", to: "OPEN", expectedStatus: "DRAFT" }).ok, false);
  assert.equal(cycleTransition.input({ cycleId: "c1", to: "FROZEN", expectedStatus: "DRAFT" }).ok, false);
  assert.equal(cycleTransition.input({ cycleId: "c1", to: "OPEN" }).ok, false);
  assert.equal(cycleTransition.input([]).ok, false);
});

test("the round.transition command bounds the override reason", () => {
  const base = { roundId: "r1", to: "FROZEN", expectedStatus: "ACTIVE" };
  assert.deepEqual(roundTransition.input({ ...base, overrideReason: "  Applicant withdrew mid-round  " }),
    { ok: true, value: { id: "r1", to: "FROZEN", expectedStatus: "ACTIVE", overrideReason: "Applicant withdrew mid-round" } });
  assert.equal((roundTransition.input({ ...base, overrideReason: "   " }) as { ok: true; value: { overrideReason: null } }).value.overrideReason, null);
  assert.equal(roundTransition.input({ ...base, overrideReason: "short" }).ok, false);
  assert.equal(roundTransition.input({ ...base, overrideReason: "x".repeat(501) }).ok, false);
  assert.equal(roundTransition.input({ ...base, overrideReason: 12 }).ok, false);
  assert.equal(roundTransition.input({ ...base, roundId: " r1" }).ok, false);
  assert.equal(roundTransition.rpc, "transition_round");
});
