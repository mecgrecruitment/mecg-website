import assert from "node:assert/strict";
import test from "node:test";
import { elements, hookHarness, text } from "./hook-harness.test-helper";

const results = {
  roundId: "round", roundName: "Speed Dating", roundStatus: "FROZEN",
  summary: { applicants: 1, graded: 1, graders: 1, thin: 0, split: 0, scores: 1 },
  applicants: [{
    applicationId: "a1", name: "Synthetic applicant", status: "INVITED", mean: 4, median: 4, count: 1, stddev: null, adjusted: 4,
    histogram: [0, 0, 0, 1, 0], thin: false, split: false,
    scores: [{ evaluatorName: "Dana", evaluatorId: "e1", session: 1, score: 4, note: "curious", submittedAt: "2026-12-01T00:00:00Z" }],
  }],
  graders: [],
};

test("CSV links name the cycle, and a note match offers no Hide button that can't hide", async (t) => {
  const run = hookHarness(t);
  const { default: Table } = await import("./speed-dating-results");
  const view = () => elements(run(() => Table({ results, cycleId: "older-cycle", canViewNotes: true, canExport: true })));
  const toggles = () => view().filter((el) => el.type === "button" && /^(Scores|Hide)$/.test(text(el)));

  const links = view().filter((el) => el.type === "a");
  assert.equal(links.length, 2);
  for (const link of links) assert.match(link.props.href, /&cycleId=older-cycle&roundId=round$/);
  assert.equal(toggles().length, 1);
  view().find((el) => el.props.type === "search")!.props.onChange({ target: { value: "curious" } });
  assert.deepEqual(toggles(), []);
  assert.match(text(view()[0]), /curious/);
});
