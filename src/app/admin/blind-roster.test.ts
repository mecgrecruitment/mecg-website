import assert from "node:assert/strict";
import test from "node:test";
import { applicantCode } from "@/lib/applicant-code";
import { blindRoster } from "./blind-roster.ts";

const ROWS = Array.from({ length: 10 }, (_, index) => ({
  id: `app-${index}`, name: `Person ${String.fromCharCode(65 + index)}`, contact: `p${index}@umich.edu`,
  status: "SUBMITTED", submittedAt: "2026-12-01T00:00:00Z", major: "Synthetic degree",
  hasResume: index % 2 === 0, hasHeadshot: true, hasAccessibilityRequest: true,
}));

test("a blind roster carries codes only, ordered by code and not by the name order it came in", () => {
  const blind = blindRoster(ROWS);
  const names = blind.map((row) => row.name);
  assert.deepEqual(names, [...names].sort(), "ordered by code");
  assert.notDeepEqual(names, ROWS.map((row) => applicantCode(row.id)), "not the input (name) order");
  assert.deepEqual(blindRoster([...ROWS].reverse()).map((row) => row.id), blind.map((row) => row.id));
  const json = JSON.stringify(blind);
  for (const secret of ["Person", "umich", "Synthetic degree"]) assert.ok(!json.includes(secret), secret);
  assert.ok(blind.every((row) => row.contact === "" && row.hasResume && !row.hasHeadshot && !row.hasAccessibilityRequest));
});
