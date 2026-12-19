import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseTransitionRows } from "../../lib/transitions.ts";
import {
  KANBAN_TRACK_CLASS_NAME,
  applicationDestinations,
  canMoveApplication,
  moveApplicationInBoard,
  moveApplicationRequest,
} from "./pipeline-kanban.ts";

const migration = readFileSync(
  new URL("../../../supabase/migrations/20261219030000_catalogue_manual_application_transitions.sql", import.meta.url),
  "utf8",
);
const transitions = parseTransitionRows(Array.from(
  migration.matchAll(/\('application',\s+'(\w+)',\s+'(\w+)',\s+'(\w+)',\s+(null|'\w+')\)/g),
  ([, from_state, to_state, capability, readiness]) => ({
    machine: "application", from_state, to_state, capability,
    readiness_check: readiness === "null" ? null : readiness.slice(1, -1),
  }),
));

test("Kanban removes the single-column template before desktop column flow", () => {
  assert.match(KANBAN_TRACK_CLASS_NAME, /sm:grid-cols-none/);
  assert.match(KANBAN_TRACK_CLASS_NAME, /sm:grid-flow-col/);
});

test("board destinations follow the manual stages seeded in the database", () => {
  assert.deepEqual(applicationDestinations(transitions, "SUBMITTED", true), ["NEEDS_INFO", "ELIGIBLE"]);
  assert.deepEqual(applicationDestinations(transitions, "INVITED", true), ["GROUP_CASE"]);
  assert.deepEqual(applicationDestinations(transitions, "FINAL_REVIEW", true), []);
});

test("Kanban hides Speed Dating from users who cannot advance", () => {
  assert.deepEqual(applicationDestinations(transitions, "ELIGIBLE", false), []);
  assert.equal(canMoveApplication(transitions, "ELIGIBLE", "INVITED", false), false);
  assert.equal(canMoveApplication(transitions, "ELIGIBLE", "INVITED", true), true);
});

test("Kanban moves reject the source, skipped stages, and decided stages", () => {
  assert.equal(canMoveApplication(transitions, "SUBMITTED", "SUBMITTED", true), false);
  assert.equal(canMoveApplication(transitions, "SUBMITTED", "ELIGIBLE", true), true);
  assert.equal(canMoveApplication(transitions, "SUBMITTED", "IN_PROCESS", true), false);
  assert.equal(canMoveApplication(transitions, "FINAL_REVIEW", "OFFERED", true), false);
});

test("manual moves are unavailable when the transition catalogue cannot be loaded", () => {
  assert.deepEqual(applicationDestinations(null, "SUBMITTED", true), []);
  assert.equal(canMoveApplication(null, "SUBMITTED", "ELIGIBLE", true), false);
});

test("optimistic moves change only the selected application", () => {
  const applications = [
    { id: "one", status: "SUBMITTED" as const, name: "Alexis" },
    { id: "two", status: "ELIGIBLE" as const, name: "Ayesha" },
  ];

  const moved = moveApplicationInBoard(applications, "one", "NEEDS_INFO");

  assert.deepEqual(moved, [
    { id: "one", status: "NEEDS_INFO", name: "Alexis" },
    applications[1],
  ]);
  assert.equal(applications[0].status, "SUBMITTED");
});

test("moves to INVITED enroll through application.advance_speed_dating, other moves flip status", () => {
  assert.deepEqual(moveApplicationRequest("cycle", "app", "INVITED"), {
    command: "application.advance_speed_dating",
    payload: { cycleId: "cycle", applicationIds: ["app"] },
  });
  assert.deepEqual(moveApplicationRequest("cycle", "app", "GROUP_CASE"), {
    command: "application.set_status",
    payload: { cycleId: "cycle", applicationId: "app", status: "GROUP_CASE" },
  });
});
