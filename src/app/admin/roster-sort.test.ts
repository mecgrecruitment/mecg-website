import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_ROSTER_SORT, formatRosterSort, parseRosterSort, sortRoster } from "./roster-sort.ts";

test("legacy sort words keep working so old links and returnTo URLs still sort", () => {
  assert.deepEqual(parseRosterSort("NAME"), { key: "name", dir: "asc" });
  assert.deepEqual(parseRosterSort("MAJOR"), { key: "major", dir: "asc" });
  assert.deepEqual(parseRosterSort("NEWEST"), { key: "submitted", dir: "desc" });
  assert.deepEqual(parseRosterSort("OLDEST"), { key: "submitted", dir: "asc" });
});

test("new keys parse with a leading minus for descending, and junk falls back to name", () => {
  assert.deepEqual(parseRosterSort("stage"), { key: "stage", dir: "asc" });
  assert.deepEqual(parseRosterSort("-evals"), { key: "evals", dir: "desc" });
  assert.deepEqual(parseRosterSort("-nonsense"), DEFAULT_ROSTER_SORT);
  assert.deepEqual(parseRosterSort(null), DEFAULT_ROSTER_SORT);
});

test("every sort serializes to a value that parses back to itself", () => {
  for (const key of ["name", "major", "stage", "submitted", "evals"] as const) {
    for (const dir of ["asc", "desc"] as const) {
      assert.deepEqual(parseRosterSort(formatRosterSort({ key, dir })), { key, dir }, `${key} ${dir}`);
    }
  }
  assert.equal(formatRosterSort(DEFAULT_ROSTER_SORT), null);
});

const ROWS = [
  { id: "1", name: "Casey", major: "cs", status: "ELIGIBLE" as const, submittedAt: "2026-10-02T00:00:00Z", evaluations: { submitted: 2 } },
  { id: "2", name: "Alex", major: "", status: "SUBMITTED" as const, submittedAt: "2026-10-03T00:00:00Z", evaluations: null },
  { id: "3", name: "Blair", major: "IOE", status: "FINAL_REVIEW" as const, submittedAt: "2026-10-01T00:00:00Z", evaluations: { submitted: 5 } },
  { id: "4", name: "Drew", major: "ee", status: "ELIGIBLE" as const, submittedAt: "2026-10-04T00:00:00Z", evaluations: { submitted: 2 } },
];
const names = (sort: string) => sortRoster(ROWS, parseRosterSort(sort)).map((row) => row.name);

test("sorting by name, date and stage", () => {
  assert.deepEqual(names("NAME"), ["Alex", "Blair", "Casey", "Drew"]);
  assert.deepEqual(names("-name"), ["Drew", "Casey", "Blair", "Alex"]);
  assert.deepEqual(names("NEWEST"), ["Drew", "Alex", "Casey", "Blair"]);
  assert.deepEqual(names("OLDEST"), ["Blair", "Casey", "Alex", "Drew"]);
  assert.deepEqual(names("stage"), ["Alex", "Casey", "Drew", "Blair"]);
  assert.deepEqual(names("-stage"), ["Blair", "Casey", "Drew", "Alex"]);
});

test("evaluation sort keeps unknown counts last in both directions and breaks ties by name", () => {
  assert.deepEqual(names("-evals"), ["Blair", "Casey", "Drew", "Alex"]);
  assert.deepEqual(names("evals"), ["Casey", "Drew", "Blair", "Alex"]);
});

test("major sort uses canonical names and puts a missing major last", () => {
  assert.deepEqual(names("MAJOR"), ["Casey", "Drew", "Blair", "Alex"]);
});

test("sorting never mutates its input", () => {
  const before = ROWS.map((row) => row.id);
  sortRoster(ROWS, { key: "stage", dir: "desc" });
  assert.deepEqual(ROWS.map((row) => row.id), before);
});
