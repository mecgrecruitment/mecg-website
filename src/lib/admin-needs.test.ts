import assert from "node:assert/strict";
import test from "node:test";
import { boardNeedsItems, roundsReadyToClose } from "./admin-needs";

const round = (overrides: Partial<{ id: string; name: string; status: string; total: number; open: number }>) => ({ id: "r", name: "Round", status: "ACTIVE", total: 4, open: 0, ...overrides });

test("a round is ready to close only when it is running with work and nothing open", () => {
  const ready = roundsReadyToClose([round({ id: "a" }), round({ id: "b", open: 1 }), round({ id: "c", total: 0 }), round({ id: "d", status: "PUBLISHED" }), round({ id: "e", status: "CLOSED" })]);
  assert.deepEqual(ready.map((item) => item.id), ["a"]);
});

test("the Board list shows counts that link to their pages, and nothing for zero or hidden sources", () => {
  const items = boardNeedsItems({ cycleId: "c1", waitingRequests: 3, unpaidRequests: 1, readyRounds: [round({ name: "Group Case" })], incidents: 2 });
  assert.deepEqual(items.map((item) => [item.count, item.href]), [
    [3, "/admin/budget?cycleId=c1"], [1, "/admin/budget?cycleId=c1"], [1, "/admin/rounds?cycleId=c1"], [2, "/admin/provisioning?cycleId=c1"],
  ]);
  assert.equal(items[0].label, "Reimbursement requests to decide");
  assert.equal(items[1].label, "Approved request not yet paid");
  assert.deepEqual(boardNeedsItems({ cycleId: "c1", waitingRequests: 0, unpaidRequests: null, readyRounds: [], incidents: null }), []);
});
