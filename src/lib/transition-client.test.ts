import assert from "node:assert/strict";
import test from "node:test";
import { interpretTransitionResponse, requestTransition, transitionRequestFor } from "./transition-client.ts";

const KEY = "11111111-1111-4111-8111-111111111111";

test("a round close is one POST with a stable Idempotency-Key and no cycle", () => {
  const { url, init } = transitionRequestFor({ machine: "round", id: "r1", to: "FROZEN", expectedStatus: "ACTIVE", key: KEY });
  assert.equal(url, "/api/cmd/round.transition");
  assert.equal((init.headers as Record<string, string>)["Idempotency-Key"], KEY);
  assert.deepEqual(JSON.parse(String(init.body)), { roundId: "r1", to: "FROZEN", expectedStatus: "ACTIVE" });
});

test("an override reason is trimmed and only sent when present", () => {
  const withReason = transitionRequestFor({ machine: "cycle", id: "c1", to: "OPEN", expectedStatus: "DRAFT", key: KEY, overrideReason: "  because we say so  " });
  assert.equal(withReason.url, "/api/cmd/cycle.transition");
  assert.deepEqual(JSON.parse(String(withReason.init.body)), { cycleId: "c1", to: "OPEN", expectedStatus: "DRAFT", overrideReason: "because we say so" });
  assert.equal("overrideReason" in JSON.parse(String(transitionRequestFor({ machine: "cycle", id: "c1", to: "OPEN", expectedStatus: "DRAFT", key: KEY, overrideReason: "   " }).init.body)), false);
});

test("responses become done, conflict, rejected-with-blockers or unknown", () => {
  assert.deepEqual(interpretTransitionResponse(200, { ok: true, commandId: KEY, result: { changed: true, status: "FROZEN" } }), { kind: "done", changed: true, status: "FROZEN" });
  assert.deepEqual(interpretTransitionResponse(200, { ok: true, result: { changed: false, status: "FROZEN" } }), { kind: "done", changed: false, status: "FROZEN" });
  assert.deepEqual(interpretTransitionResponse(409, { error: "This changed.", snapshot: { id: "r1", status: "FROZEN" } }), { kind: "conflict", message: "This changed.", currentStatus: "FROZEN" });
  assert.deepEqual(interpretTransitionResponse(409, { error: "This changed.", snapshot: null }), { kind: "conflict", message: "This changed.", currentStatus: null });
  const blocker = { code: "NO_APPLICANTS", message: "None.", severity: "blocker", overridable: true, fix: "round.coverage", fixId: "r1", count: 0 };
  const rejected = interpretTransitionResponse(422, { error: "Cannot close.", detail: { blockers: [blocker], canOverride: true } });
  assert.equal(rejected.kind, "rejected");
  assert.equal(rejected.kind === "rejected" && rejected.canOverride, true);
  assert.equal(rejected.kind === "rejected" && rejected.blockers[0].code, "NO_APPLICANTS");
  assert.deepEqual(interpretTransitionResponse(403, { error: "forbidden" }), { kind: "rejected", status: 403, message: "forbidden", blockers: [], canOverride: false });
  // A timeout or server error can follow a committed write: never call it a rejection.
  assert.deepEqual(interpretTransitionResponse(500, { error: "x" }), { kind: "unknown" });
  assert.deepEqual(interpretTransitionResponse(408, { error: "x" }), { kind: "unknown" });
  // A 2xx the server did not acknowledge as a command result proves nothing either way.
  assert.deepEqual(interpretTransitionResponse(200, { nope: true }), { kind: "unknown" });
});

test("a network failure is unknown, not rejected", async () => {
  const outcome = await requestTransition({ machine: "round", id: "r1", to: "FROZEN", expectedStatus: "ACTIVE", key: KEY }, 50, async () => { throw new TypeError("network"); });
  assert.deepEqual(outcome, { kind: "unknown" });
  const done = await requestTransition({ machine: "round", id: "r1", to: "FROZEN", expectedStatus: "ACTIVE", key: KEY }, 50, async () => Response.json({ ok: true, result: { changed: true, status: "FROZEN" } }));
  assert.equal(done.kind, "done");
});
