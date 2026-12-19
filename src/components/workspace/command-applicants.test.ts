import assert from "node:assert/strict";
import test from "node:test";
import { applicantCode } from "@/lib/applicant-code";
import { applicationStatusLabel } from "@/lib/labels";
import { commandApplicantsFor } from "./command-applicants.ts";
import { parseCommandApplicants } from "./command-applicants-payload.ts";

const ROWS = [
  { id: "a1", status: "SUBMITTED", name: "Priya Raman", contact: "praman@umich.edu" },
  { id: "a2", status: "FINAL_REVIEW", name: "Sam Ortiz", contact: "sortiz@umich.edu" },
];

test("a blind viewer's list holds applicant codes and no name or contact anywhere", () => {
  const payload = commandApplicantsFor(ROWS, true, 10);
  assert.equal(payload.blind, true);
  assert.deepEqual(payload.applicants.map((applicant) => applicant.label).sort(), [applicantCode("a1"), applicantCode("a2")].sort());
  const json = JSON.stringify(payload);
  for (const secret of ["Priya", "Raman", "praman", "umich", "Ortiz"]) assert.ok(!json.includes(secret), secret);
  assert.ok(payload.applicants.every((applicant) => !("contact" in applicant)));
});

test("an operator's list carries names and contact for matching, and the status as the hint", () => {
  const payload = commandApplicantsFor(ROWS, false, 10);
  assert.deepEqual(payload.applicants[0], { id: "a1", label: "Priya Raman", contact: "praman@umich.edu", hint: applicationStatusLabel("SUBMITTED") });
});

test("the list is bounded and says when it was cut", () => {
  const payload = commandApplicantsFor(ROWS, false, 1);
  assert.equal(payload.applicants.length, 1);
  assert.equal(payload.truncated, true);
  assert.equal(commandApplicantsFor(ROWS, false, 2).truncated, false);
});

test("parsing rejects malformed bodies and drops a contact a blind payload should not have", () => {
  assert.equal(parseCommandApplicants(null), null);
  assert.equal(parseCommandApplicants({ blind: "no", applicants: [] }), null);
  assert.equal(parseCommandApplicants({ blind: false, applicants: [{ id: 1, label: "x" }] }), null);
  const parsed = parseCommandApplicants({ blind: true, applicants: [{ id: "a", label: "Applicant 1", contact: "leak@umich.edu" }] });
  assert.deepEqual(parsed?.applicants, [{ id: "a", label: "Applicant 1" }]);
});

// Rows arrive sorted by real name (the roster query). A blind viewer must not be able to read that
// order back from the codes, so the list is sorted by code, and the cut keeps the lowest codes.
const NAMED = Array.from({ length: 12 }, (_, index) => ({
  id: `id-${index}`, status: "SUBMITTED", name: `Name ${String.fromCharCode(65 + index)}`, contact: `n${index}@umich.edu`,
}));

test("a blind list is ordered by applicant code, not by the name order of its input", () => {
  const labels = commandApplicantsFor(NAMED, true, 100).applicants.map((applicant) => applicant.label);
  assert.deepEqual(labels, [...labels].sort());
  const byName = NAMED.map((row) => applicantCode(row.id));
  assert.notDeepEqual(labels, byName, "fixture must not already be in code order");
  // Same output whatever order the server happened to read the rows in.
  const reversed = commandApplicantsFor([...NAMED].reverse(), true, 100).applicants.map((applicant) => applicant.label);
  assert.deepEqual(reversed, labels);
});

test("a blind list's cut is taken after sorting by code, so which applicants survive says nothing about names", () => {
  const all = commandApplicantsFor(NAMED, true, 100).applicants.map((applicant) => applicant.id);
  const cut = commandApplicantsFor(NAMED, true, 3);
  assert.deepEqual(cut.applicants.map((applicant) => applicant.id), all.slice(0, 3));
  assert.equal(cut.truncated, true);
});

test("an operator's list keeps the name order", () => {
  assert.deepEqual(commandApplicantsFor(NAMED, false, 100).applicants.map((applicant) => applicant.label), NAMED.map((row) => row.name));
});
