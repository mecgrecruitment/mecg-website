import assert from "node:assert/strict";
import test from "node:test";
import { createActionKey, decisionConflictMessage, interpretCommandResponse, offerConflictMessage, sendCommand } from "./client.ts";

test("one key per action: reused while the same content is retried, new when it changes or the action settles", () => {
  let n = 0;
  const keys = createActionKey(() => `key-${++n}`);
  const payload = { decisionId: "d1" };
  const first = keys.keyFor("decision.release", payload);
  assert.equal(keys.keyFor("decision.release", { ...payload }), first, "a retry after a lost answer sends the same key");
  assert.equal(keys.keyFor("decision.release", { decisionId: "d2" }), "key-2", "different content is a different action");
  keys.settled();
  assert.equal(keys.keyFor("decision.release", { decisionId: "d2" }), "key-3", "after a definite answer a new press is a new action");
});

test("a 200 with ok:true carries the result; a 200 without it is not a confirmation", () => {
  assert.deepEqual(interpretCommandResponse(200, { ok: true, commandId: "c", result: { released: true } }), { kind: "ok", result: { released: true } });
  assert.deepEqual(interpretCommandResponse(200, { fine: true }), { kind: "unconfirmed" });
  assert.deepEqual(interpretCommandResponse(200, null), { kind: "unconfirmed" });
});

test("409 is a conflict with the current snapshot, 422 a blocked rule with its blockers", () => {
  const conflict = interpretCommandResponse(409, { error: "changed", snapshot: { status: "RELEASED" } });
  assert.deepEqual(conflict, { kind: "conflict", message: "changed", snapshot: { status: "RELEASED" } });
  assert.deepEqual(interpretCommandResponse(409, { error: "changed" }), { kind: "conflict", message: "changed", snapshot: null });
  const blocked = interpretCommandResponse(422, { error: "x", detail: { code: "APPROVALS_REQUIRED", blockers: [
    { code: "APPROVALS_REQUIRED", message: "server line" }, { code: "SOMETHING_NEW", message: "kept as the server wrote it" }, { code: 5 }, "junk"] } });
  assert.equal(blocked.kind, "blocked");
  assert.ok(blocked.kind === "blocked");
  assert.deepEqual(blocked.blockers.map((b) => b.code), ["APPROVALS_REQUIRED", "SOMETHING_NEW"]);
  assert.match(blocked.blockers[0].message, /Two active, unconflicted panel approvals/, "release codes use the fuller client wording");
  assert.equal(blocked.blockers[1].message, "kept as the server wrote it");
});

test("other 4xx are rejected with a safe message; 5xx, 408 and lost answers are unconfirmed", () => {
  assert.deepEqual(interpretCommandResponse(403, { error: "Forbidden" }), { kind: "rejected", message: "Forbidden" });
  assert.deepEqual(interpretCommandResponse(429, {}), { kind: "rejected", message: "That was not allowed." });
  for (const status of [408, 500, 502, 503, 504]) assert.deepEqual(interpretCommandResponse(status, { error: "x" }), { kind: "unconfirmed" });
});

test("sendCommand posts JSON with the Idempotency-Key and reports a network failure as unconfirmed", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok: typeof fetch = async (url, init) => { seen = { url: String(url), init: init ?? {} }; return new Response(JSON.stringify({ ok: true, result: { x: 1 } }), { status: 200 }); };
  assert.deepEqual(await sendCommand("offer.respond", { a: 1 }, "k1", 1000, ok), { kind: "ok", result: { x: 1 } });
  assert.equal(seen!.url, "/api/cmd/offer.respond");
  assert.equal((seen!.init.headers as Record<string, string>)["Idempotency-Key"], "k1");
  assert.equal(seen!.init.body, JSON.stringify({ a: 1 }));
  const lost: typeof fetch = async () => { throw new TypeError("connection reset"); };
  assert.deepEqual(await sendCommand("offer.respond", {}, "k1", 1000, lost), { kind: "unconfirmed" });
});

test("conflict messages say where the decision or offer stands now", () => {
  assert.match(decisionConflictMessage({ status: "LOCKED", outcome: "OFFER", approvals: 2 }), /It is now ready to send \(Offer a spot\), with 2 of 2 approvals/);
  assert.match(decisionConflictMessage(null), /Reload/);
  assert.equal(offerConflictMessage({ response: "ACCEPTED" }), "You already accepted this offer.");
  assert.equal(offerConflictMessage({ response: "DECLINED" }), "You already declined this offer.");
  assert.equal(offerConflictMessage({ response: null, expired: true }), "This offer has expired.");
});
