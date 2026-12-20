import assert from "node:assert/strict";
import test from "node:test";
import { parseReadiness } from "./readiness";

const healthy = {
  ready: true,
  checkedAt: "2026-10-21T16:00:00Z",
  requestId: "a9c01d4c-268f-4e61-af00-8f667d4cb982",
  database: { ok: true, latencyMs: 0 },
  configuration: { clerk: true, publicSupabase: true, serviceRole: true, resend: true, contactRecipient: true, cronSecret: true },
};

test("a complete degraded report is still usable, including the Clerk check", () => {
  const failure = { ...healthy, ready: false, configuration: { ...healthy.configuration, clerk: false } };
  assert.deepEqual(parseReadiness(healthy, 200), healthy);
  assert.deepEqual(parseReadiness(failure, 503), failure);
  assert.equal(parseReadiness(failure, 200), null);
  assert.equal(parseReadiness(healthy, 503), null);
});

test("partial or contradictory probe responses cannot show a healthy result", () => {
  for (const patch of [
    { checkedAt: "wrong" }, { requestId: "-".repeat(36) }, { database: { ok: true, latencyMs: -1 } },
    { database: { ok: false, latencyMs: 1 } }, { configuration: { ...healthy.configuration, resend: false } },
    { configuration: { ...healthy.configuration, clerk: undefined } }, { configuration: { ...healthy.configuration, serviceRole: "ok" } },
  ]) assert.equal(parseReadiness({ ...healthy, ...patch }, 200), null);
});
