import assert from "node:assert/strict";
import test from "node:test";
import { recruitmentAgenda } from "./recruitment-agenda";

test("live published events remain on the agenda through their ending time only", () => {
  const at = new Date("2026-10-21T16:00:00Z");
  const event = (hour: number, status = "PUBLISHED") => ({
    starts_at: `2026-10-21T${hour}:00:00Z`, ends_at: `2026-10-21T${hour + 1}:00:00Z`, status,
  });
  const rows = [event(10), event(11), event(14, "CANCELLED"), event(15), event(16), event(17, "DRAFT"),
    event(17, "CLOSED"), event(18)];
  assert.deepEqual(recruitmentAgenda(rows, at), {
    past: [rows[1], rows[0]], live: [rows[3], rows[4]], upcoming: [rows[7]],
    drafts: [rows[5]], inactive: [rows[2], rows[6]],
  });
});
