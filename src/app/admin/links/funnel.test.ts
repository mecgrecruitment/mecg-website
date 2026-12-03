import assert from "node:assert/strict";
import test from "node:test";
import { NO_LINK, summarizeFunnel } from "./funnel";

const person = (id: string, email: string | null) => ({ pnm_id: id, pnms: { normalized_contact: email } });

test("summarizeFunnel counts each stage once per person and follows sign-ups by email", () => {
  const { stages, sources } = summarizeFunnel({
    linkVisits: 120,
    signups: [
      { email: "a@umich.edu", how_heard: "link:diag-flyer" },
      { email: "A@umich.edu ", how_heard: "link:diag-flyer" },
      { email: "b@umich.edu", how_heard: "A friend · link:ig-story" },
      { email: "c@umich.edu", how_heard: "A friend" },
    ],
    checkins: [person("p1", "a@umich.edu"), person("p1", "a@umich.edu"), person("p2", "b@umich.edu"), person("p9", "walkin@umich.edu")],
    applications: [{ ...person("p1", "a@umich.edu"), status: "SUBMITTED" }, { ...person("p2", "b@umich.edu"), status: "DRAFT" }],
  });
  assert.deepEqual(stages.map((stage) => stage.count), [120, 3, 3, 2, 1]);
  assert.deepEqual(sources, [
    { source: "diag-flyer", signups: 1, checkedIn: 1, applied: 1 },
    { source: "ig-story", signups: 1, checkedIn: 1, applied: 0 },
    { source: NO_LINK, signups: 1, checkedIn: 0, applied: 0 },
  ]);
});
