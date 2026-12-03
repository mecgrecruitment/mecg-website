import assert from "node:assert/strict";
import test from "node:test";
import { guessEventKind, parseEventRows, parseTimeRange } from "./event-import";

test("parseTimeRange reads the shapes the rush sheet uses", () => {
  assert.deepEqual(parseTimeRange("4–7 PM"), { start: [16, 0], end: [19, 0] });
  assert.deepEqual(parseTimeRange("7:30-9 pm"), { start: [19, 30], end: [21, 0] });
  assert.deepEqual(parseTimeRange("11 AM – 1 PM"), { start: [11, 0], end: [13, 0] });
  assert.deepEqual(parseTimeRange("11–1 PM"), { start: [11, 0], end: [13, 0] });
  assert.deepEqual(parseTimeRange("6 to 7:30pm"), { start: [18, 0], end: [19, 30] });
  assert.deepEqual(parseTimeRange("6 PM"), { start: [18, 0], end: [19, 0] });
  assert.equal(parseTimeRange("soon"), null);
  assert.equal(parseTimeRange("9–7 PM AM"), null);
});

test("parseEventRows reads a pasted Google Sheets block and skips the header", () => {
  const pasted = [
    "Date\tEvent\tTime\tLocation",
    "Wed Jan 13\tUnion Winterfest\t4–7 PM\tMichigan Union",
    "Fri Jan 15\tNorth Winterfest\t1–4 PM\tPierpont Commons",
    "Wed Jan 20\tMass Meeting\t7:30–9 PM\t—",
  ].join("\n");
  const { events, problems } = parseEventRows(pasted, 2027);
  assert.equal(problems.length, 0);
  assert.equal(events.length, 3);
  assert.equal(events[0].date, "2027-01-13T21:00:00.000Z");
  assert.equal(events[0].endsAt, "2027-01-14T00:00:00.000Z");
  assert.equal(events[0].checkinOpensAt, "2027-01-13T20:30:00.000Z");
  assert.equal(events[2].kind, "MASS_MEETING");
  assert.equal(events[2].location, "");
});

test("parseEventRows reads a markdown table and reports rows it cannot read", () => {
  const { events, problems } = parseEventRows("| Date | Event | Time | Location |\n|---|---|---|---|\n| 1/28 | Meet the Members | 6–7:30 PM | Duderstadt |\n| Feb 30 | Ghost | 6 PM | |\n| Jan 31 | Case Night | sometime | |", 2027);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "MIXER");
  assert.deepEqual(problems.map((problem) => problem.line), [4, 5]);
});

test("guessEventKind falls back to Other", () => {
  assert.equal(guessEventKind("Professional Panel"), "SOCIAL");
  assert.equal(guessEventKind("Something new"), "GENERAL");
});
