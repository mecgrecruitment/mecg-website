import assert from "node:assert/strict";
import test from "node:test";
import { canRefreshApplicantStatus, formatLastChecked } from "./status-refresh-state.ts";

test("status refresh runs only when the page can safely request it", () => {
  assert.equal(canRefreshApplicantStatus({ hidden: false, online: true, pendingActions: 0, refreshing: false }), true);

  assert.equal(canRefreshApplicantStatus({ hidden: true, online: true, pendingActions: 0, refreshing: false }), false);
  assert.equal(canRefreshApplicantStatus({ hidden: false, online: false, pendingActions: 0, refreshing: false }), false);
  assert.equal(canRefreshApplicantStatus({ hidden: false, online: true, pendingActions: 1, refreshing: false }), false);
  assert.equal(canRefreshApplicantStatus({ hidden: false, online: true, pendingActions: 0, refreshing: true }), false);
});

