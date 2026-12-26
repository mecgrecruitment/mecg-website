import assert from "node:assert/strict";
import test from "node:test";
import { summarizeImpressions } from "./impressions";

const rows = [
  { application_id: "a", tags: ["curious"], note: " Asked good questions " },
  { application_id: "a", tags: ["curious", "quiet"], note: "" },
];

test("impressions group per applicant, and the blind view gets no free text", () => {
  assert.deepEqual(summarizeImpressions(rows, false).get("a"), { count: 2, topTags: ["curious", "quiet"], notes: ["Asked good questions"] });
  assert.deepEqual(summarizeImpressions(rows, true).get("a")?.notes, []);
});
