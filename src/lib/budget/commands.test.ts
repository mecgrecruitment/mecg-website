import assert from "node:assert/strict";
import test from "node:test";
import { createCommandHandler, createCommandRegistry, type CommandDeps } from "../kernel/command.ts";
import { budgetAct, budgetCommands, budgetSubmit } from "./commands.ts";

const KEY = "22222222-2222-4222-8222-222222222222";
const ID = "00000000-0000-4000-8000-000000000010";
const form = { kind: "REIMBURSEMENT", title: "  Pizza  ", category: "EVENTS", amountCents: 8450, spentOn: "2026-11-10", receiptUrl: "", notes: " " };

test("both budget commands are registered under budget.* names and cmd_budget_* functions", () => {
  assert.deepEqual(budgetCommands.map((c) => [c.name, c.rpc]), [["budget.submit", "cmd_budget_submit"], ["budget.act", "cmd_budget_act"]]);
  assert.doesNotThrow(() => createCommandRegistry(budgetCommands));
});

test("submit validates with the shared model rules and trims", () => {
  const ok = budgetSubmit.input({ id: null, revision: 0, request: form });
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.value.request, { ...form, title: "Pizza", notes: "" });
  assert.deepEqual(budgetSubmit.args!(ok.ok ? ok.value : (undefined as never)), {
    p_expected_revision: 0, p_request_id: null, p_payload: { ...form, title: "Pizza", notes: "" },
  });
  for (const input of [
    { id: null, revision: 1, request: form },
    { id: ID, revision: 0, request: form },
    { id: "nope", revision: 1, request: form },
    { id: ID, revision: 1.5, request: form },
    { id: ID, revision: 1, request: { ...form, amountCents: 0 } },
    { id: ID, revision: 1, request: { ...form, spentOn: null } },
    { id: ID, revision: 1, request: form, extra: true },
    { id: ID, revision: 1 },
    null,
    [],
  ]) assert.equal(budgetSubmit.input(input).ok, false, JSON.stringify(input));
});

test("act validates each action's payload and maps to the RPC arguments", () => {
  const deny = budgetAct.input({ id: ID, revision: 2, action: "DENY", payload: { note: "  Over budget  " } });
  assert.ok(deny.ok);
  assert.deepEqual(budgetAct.args!(deny.ok ? deny.value : (undefined as never)), {
    p_expected_revision: 2, p_request_id: ID, p_action: "DENY", p_payload: { note: "Over budget" },
  });
  assert.ok(budgetAct.input({ id: ID, revision: 3, action: "WITHDRAW", payload: {} }).ok);
  assert.ok(budgetAct.input({ id: ID, revision: 3, action: "MARK_PAID", payload: { paidOn: "2026-11-14", paymentNote: "" } }).ok);
  for (const input of [
    { id: ID, revision: 1, action: "DELETE", payload: {} },
    { id: "nope", revision: 1, action: "APPROVE", payload: { note: "" } },
    { id: ID, revision: 0, action: "APPROVE", payload: { note: "" } },
    { id: ID, revision: 1, action: "DENY", payload: { note: " " } },
    { id: ID, revision: 1, action: "MARK_PAID", payload: { paidOn: "soon", paymentNote: "" } },
    { id: ID, revision: 1, action: "WITHDRAW", payload: { note: "" } },
    { id: ID, revision: 1, action: "APPROVE", payload: { note: "" }, extra: 1 },
  ]) assert.equal(budgetAct.input(input).ok, false, JSON.stringify(input));
});

// The write path has no TypeScript role gate: whatever the caller's memberships
// say, a signed-in user reaches the RPC and Postgres decides.
test("the command route does not consult memberships; Postgres refusals map to 403 and 409", async () => {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  let error: { code: string; message: string; details?: string } | null = null;
  const deps: CommandDeps = {
    currentUser: async () => ({ id: "plain-member", memberships: [{ role: "MEMBER", active: true }] } as { id: string }),
    createClient: async () => ({ rpc: async (fn, args) => { calls.push({ fn, args }); return { data: error ? null : { status: "APPROVED" }, error }; } }),
    checkRateLimitStatus: async () => "allowed",
  };
  const handle = createCommandHandler(createCommandRegistry(budgetCommands), deps);
  const request = () => new Request("http://localhost/api/cmd/budget.act", {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": KEY },
    body: JSON.stringify({ id: ID, revision: 2, action: "APPROVE", payload: { note: "" } }),
  });

  const ok = await handle(request(), { name: "budget.act" });
  assert.equal(ok.status, 200, "a plain member's call is forwarded; the database is the gate");
  assert.deepEqual(calls[0], { fn: "cmd_budget_act", args: { p_command_id: KEY, p_expected_revision: 2, p_request_id: ID, p_action: "APPROVE", p_payload: { note: "" } } });

  error = { code: "42501", message: "Board access required" };
  const refused = await handle(request(), { name: "budget.act" });
  assert.equal(refused.status, 403);
  assert.equal(((await refused.json()) as { error: string }).error, "Board access required");

  error = { code: "40001", message: "x", details: JSON.stringify({ id: ID, status: "APPROVED", revision: 3 }) };
  const conflict = await handle(request(), { name: "budget.act" });
  assert.equal(conflict.status, 409);
  assert.deepEqual(((await conflict.json()) as { snapshot: unknown }).snapshot, { id: ID, status: "APPROVED", revision: 3 });

  error = { code: "P0001", message: "This request is paid and cannot take that step." };
  assert.equal((await handle(request(), { name: "budget.act" })).status, 422);
});
