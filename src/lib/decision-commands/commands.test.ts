import assert from "node:assert/strict";
import test from "node:test";
import { createCommandHandler, createCommandRegistry, type CommandDeps } from "../kernel/command.ts";
import { commands } from "../kernel/registry.ts";
import { decisionApprove, decisionCommands, decisionRecord, decisionRelease, decisionReleaseBatch, offerRespond } from "./commands.ts";

const KEY = "33333333-3333-4333-8333-333333333333";

test("every decision command is registered under its name, kernel function and a rate limit", () => {
  assert.deepEqual(decisionCommands.map((c) => [c.name, c.rpc]), [
    ["decision.record", "cmd_decision_record"],
    ["decision.approve", "cmd_decision_approve"],
    ["decision.release", "cmd_decision_release"],
    ["decision.release_batch", "cmd_decision_release_batch"],
    ["offer.respond", "cmd_offer_respond"],
  ]);
  for (const command of decisionCommands) {
    assert.ok(command.rateLimit, command.name);
    assert.equal(commands.get(command.name)?.rpc, command.rpc, `${command.name} is reachable through /api/cmd`);
  }
  assert.doesNotThrow(() => createCommandRegistry(decisionCommands));
});

test("record trims the reason, names only the applicant and maps to the RPC arguments", () => {
  const ok = decisionRecord.input({ applicationId: "app-1", outcome: "OFFER", reason: "  Strong evidence  " });
  assert.ok(ok.ok);
  assert.deepEqual(decisionRecord.args!(ok.ok ? ok.value : (undefined as never)), { p_application_id: "app-1", p_outcome: "OFFER", p_reason: "Strong evidence" });
  for (const input of [
    { applicationId: "app-1", outcome: "MAYBE", reason: "x" },
    { applicationId: "app-1", outcome: "OFFER", reason: "   " },
    { applicationId: "app-1", outcome: "OFFER", reason: "x".repeat(4001) },
    { applicationId: "", outcome: "OFFER", reason: "x" },
    { applicationId: " app-1", outcome: "OFFER", reason: "x" },
    // The cycle is derived from the application in the database, never taken from the client.
    { applicationId: "app-1", outcome: "OFFER", reason: "x", cycleId: "c" },
    null, [], "x",
  ]) assert.equal(decisionRecord.input(input).ok, false, JSON.stringify(input));
});

test("approve and release take only a decision (and the status the caller saw for approval)", () => {
  const approve = decisionApprove.input({ decisionId: "d1", expectedStatus: "APPROVED" });
  assert.ok(approve.ok);
  assert.deepEqual(decisionApprove.args!(approve.ok ? approve.value : (undefined as never)), { p_decision_id: "d1", p_expected_status: "APPROVED" });
  for (const input of [{ decisionId: "d1", expectedStatus: "LOCKED" }, { decisionId: "d1" }, { decisionId: 4, expectedStatus: "PENDING" }, { decisionId: "d1", expectedStatus: "PENDING", extra: 1 }]) {
    assert.equal(decisionApprove.input(input).ok, false, JSON.stringify(input));
  }
  const release = decisionRelease.input({ decisionId: "d1" });
  assert.ok(release.ok);
  assert.deepEqual(decisionRelease.args!(release.ok ? release.value : (undefined as never)), { p_decision_id: "d1", p_expected_status: "LOCKED" });
  assert.equal(decisionRelease.input({ decisionId: "d1", expectedStatus: "APPROVED" }).ok, false);
});

test("release_batch accepts only a well-formed reviewed cohort", () => {
  const items = [{ decisionId: "d1", outcome: "OFFER", reasonCode: null }, { decisionId: "d2", outcome: "REJECT", reasonCode: "ACTOR_CONFLICT" }];
  const ok = decisionReleaseBatch.input({ cycleId: "c1", items });
  assert.ok(ok.ok);
  assert.deepEqual(decisionReleaseBatch.args!(ok.ok ? ok.value : (undefined as never)), { p_cycle_id: "c1", p_items: items });
  for (const input of [
    { cycleId: "c1", items: [{ decisionId: "d1", outcome: "OFFER", reasonCode: "provider email failure" }] },
    { cycleId: "c1", items: [items[0], items[0]] },
    { cycleId: "c1", items: "all" },
    { cycleId: "c1", items: Array.from({ length: 2001 }, (_, i) => ({ decisionId: `d${i}`, outcome: "OFFER", reasonCode: null })) },
    { cycleId: "", items },
    { cycleId: "c1" },
  ]) assert.equal(decisionReleaseBatch.input(input).ok, false, JSON.stringify(input).slice(0, 80));
  assert.equal(decisionReleaseBatch.maxBytes, 1024 * 1024);
});

test("offer.respond needs a boolean answer and the response the applicant saw", () => {
  const ok = offerRespond.input({ applicationId: "app-1", accept: false, expectedResponse: null });
  assert.ok(ok.ok);
  assert.deepEqual(offerRespond.args!(ok.ok ? ok.value : (undefined as never)), { p_application_id: "app-1", p_accept: false, p_expected_response: null });
  assert.ok(offerRespond.input({ applicationId: "app-1", accept: true, expectedResponse: "ACCEPTED" }).ok);
  for (const input of [{ applicationId: "app-1", accept: "yes", expectedResponse: null }, { applicationId: "app-1", accept: true, expectedResponse: "MAYBE" }, { applicationId: "app-1", accept: true }]) {
    assert.equal(offerRespond.input(input).ok, false, JSON.stringify(input));
  }
});

// There is no TypeScript role gate: a signed-in caller reaches the RPC and Postgres decides.
test("the command route forwards the Idempotency-Key and maps database answers (403, 409, 422)", async () => {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  let error: { code: string; message: string; details?: string } | null = null;
  const deps: CommandDeps = {
    currentUser: async () => ({ id: "applicant" }),
    createClient: async () => ({ rpc: async (fn, args) => { calls.push({ fn, args }); return { data: error ? null : { released: true }, error }; } }),
    checkRateLimitStatus: async () => "allowed",
  };
  const handle = createCommandHandler(createCommandRegistry(decisionCommands), deps);
  const request = () => new Request("http://localhost/api/cmd/decision.release", {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": KEY }, body: JSON.stringify({ decisionId: "d1" }),
  });
  const ok = await handle(request(), { name: "decision.release" });
  assert.equal(ok.status, 200);
  assert.deepEqual(calls[0], { fn: "cmd_decision_release", args: { p_command_id: KEY, p_decision_id: "d1", p_expected_status: "LOCKED" } });

  error = { code: "42501", message: "forbidden" };
  assert.equal((await handle(request(), { name: "decision.release" })).status, 403);

  error = { code: "40001", message: "x", details: JSON.stringify({ decisionId: "d1", status: "RELEASED" }) };
  const conflict = await handle(request(), { name: "decision.release" });
  assert.equal(conflict.status, 409);
  assert.deepEqual(((await conflict.json()) as { snapshot: unknown }).snapshot, { decisionId: "d1", status: "RELEASED" });

  error = { code: "P0001", message: "The applicant withdrew.", details: JSON.stringify({ code: "APPLICATION_WITHDRAWN", blockers: [{ code: "APPLICATION_WITHDRAWN", message: "The applicant withdrew." }] }) };
  const blocked = await handle(request(), { name: "decision.release" });
  assert.equal(blocked.status, 422);
  assert.deepEqual(((await blocked.json()) as { detail: { code: string } }).detail.code, "APPLICATION_WITHDRAWN");
});
