import test from "node:test";
import assert from "node:assert/strict";
import { summarizeLinks } from "./summary.ts";

test("visits and sign-ups line up per tag, best links first", () => {
  const rows = summarizeLinks(
    [
      { source: "diag-flyer", day: "2027-01-10", visits: 4 },
      { source: "diag-flyer", day: "2026-12-01", visits: 10 },
      { source: "ig-story", day: "2027-01-12", visits: 30 },
    ],
    [{ how_heard: "link:diag-flyer" }, { how_heard: "A friend · link:diag-flyer" }, { how_heard: "link:mass-meeting" }, { how_heard: "Instagram" }, { how_heard: null }],
    new Date("2027-01-12T18:00:00Z"),
  );
  assert.deepEqual(rows, [
    { source: "diag-flyer", week: 4, total: 14, signups: 2 },
    { source: "mass-meeting", week: 0, total: 0, signups: 1 },
    { source: "ig-story", week: 30, total: 30, signups: 0 },
  ]);
});

test("the seven-day window follows the Detroit date in the evening", () => {
  const visits = ["06", "07", "08", "09", "10", "11", "12"].map((day) => ({ source: "a", day: `2027-01-${day}`, visits: 1 }));
  // 9 p.m. in Detroit is already the 13th in UTC.
  assert.equal(summarizeLinks(visits, [], new Date("2027-01-13T02:00:00Z"))[0].week, 7);
});
