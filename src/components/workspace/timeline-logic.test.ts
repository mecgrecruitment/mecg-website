import assert from "node:assert/strict";
import test from "node:test";
import { sortTimeline } from "./timeline-logic.ts";

test("timeline orders newest first by default and can run oldest first, without mutating", () => {
  const entries = [{ at: "2026-10-02T00:00:00Z" }, { at: "2026-10-03T00:00:00Z" }, { at: "2026-10-01T00:00:00Z" }];
  assert.deepEqual(sortTimeline(entries).map((entry) => entry.at.slice(8, 10)), ["03", "02", "01"]);
  assert.deepEqual(sortTimeline(entries, "oldest").map((entry) => entry.at.slice(8, 10)), ["01", "02", "03"]);
  assert.equal(entries[0].at, "2026-10-02T00:00:00Z");
});
