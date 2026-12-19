import assert from "node:assert/strict";
import test from "node:test";
import { createCommandHandler, type CommandDeps, type CommandRpcClient } from "./command.ts";
import { commands } from "./registry.ts";
import { routerCommands } from "./router-commands.ts";

const KEY = "22222222-2222-4222-8222-222222222222";
const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function parse(name: string, body: unknown) {
  return commands.get(name)!.input(body);
}
function accepted(name: string, body: unknown) {
  const result = parse(name, body);
  assert.ok(result.ok, `${name} should accept ${JSON.stringify(body)}: ${result.ok ? "" : result.error}`);
  return result.value;
}
function refused(name: string, body: unknown) {
  assert.equal(parse(name, body).ok, false, `${name} should refuse ${JSON.stringify(body)}`);
}

test("the router's 28 actions are registered as commands, with no rate limit (the router had none)", () => {
  const names = routerCommands.map((command) => command.name).sort();
  assert.deepEqual(names, [
    "applicant.add", "application.advance_speed_dating", "application.set_status",
    "assignment.assign", "assignment.reassign", "assignment.unassign",
    "cycle.clone", "cycle.set_questions", "cycle.set_window",
    "event.set_grading",
    "group.assign", "group.create", "group.delete", "group.form", "group.unassign",
    "hash.apply_stage", "hash.open_ballot", "hash.reveal_ballot", "hash.seal_ballot", "hash.set_presenting", "hash.set_stage",
    "membership.add_existing", "membership.deactivate", "membership.provision", "membership.restore", "membership.set_role",
    "rubric.set_criteria", "slot.create",
  ]);
  for (const name of names) {
    assert.ok(commands.has(name), name);
    assert.equal(commands.get(name)!.rateLimit, undefined, `${name} must not add a limit the router lacked`);
    assert.equal(commands.get(name)!.maxBytes, 64 * 1024, `${name} keeps the router's body bound`);
    assert.match(commands.get(name)!.rpc, /^cmd_/);
  }
  // The two status actions forward to the transition commands that already existed.
  assert.ok(commands.has("round.transition") && commands.has("cycle.transition"));
});

test("every command needs a cycle and a JSON object", () => {
  for (const command of routerCommands) {
    refused(command.name, null);
    refused(command.name, []);
    refused(command.name, {});
    refused(command.name, { cycleId: "" });
    refused(command.name, { cycleId: 5 });
    refused(command.name, { cycleId: " cycle-1" });
  }
});

test("Hash ballots take one applicant and a real stage, and name the operation to SQL", () => {
  for (const [name, operation] of [["hash.open_ballot", "open"], ["hash.seal_ballot", "seal"], ["hash.reveal_ballot", "reveal"]] as const) {
    const value = accepted(name, { cycleId: "cycle-1", applicationId: "one", stage: "GROUP_CASE" });
    assert.deepEqual(commands.get(name)!.args?.(value), { p_operation: operation, p_cycle_id: "cycle-1", p_application_id: "one", p_stage: "GROUP_CASE" });
    accepted(name, { cycleId: "cycle-1", applicationId: "one", stage: "FINAL" });
    for (const body of [
      { cycleId: "cycle-1", applicationId: "", stage: "FINAL" },
      { cycleId: "cycle-1", applicationId: " ", stage: "FINAL" },
      { cycleId: "cycle-1", applicationId: 5, stage: "FINAL" },
      { cycleId: "cycle-1", applicationId: "one", stage: "NOPE" },
      { cycleId: "cycle-1", applicationId: "one" },
    ]) refused(name, body);
  }
});

test("a malformed stage action can neither close voting nor turn a single result into a bulk write", () => {
  const scope = { cycleId: "cycle-1", applicationId: "one", stage: "GROUP_CASE" };
  for (const body of [
    { cycleId: "cycle-1" },
    { cycleId: "cycle-1", stage: "" },
    { cycleId: "cycle-1", stage: "NOPE", quorum: 2 },
    { cycleId: "cycle-1", stage: "GROUP_CASE", quorum: 0 },
    { cycleId: "cycle-1", stage: "GROUP_CASE", quorum: 501 },
    { cycleId: "cycle-1", stage: "GROUP_CASE", quorum: 1.5 },
  ]) refused("hash.set_stage", body);
  assert.deepEqual(commands.get("hash.set_stage")!.args?.(accepted("hash.set_stage", { cycleId: "cycle-1", stage: null })), { p_cycle_id: "cycle-1", p_stage: null, p_quorum: null });
  assert.deepEqual(commands.get("hash.set_stage")!.args?.(accepted("hash.set_stage", { cycleId: "cycle-1", stage: "GROUP_CASE", quorum: 2 })), { p_cycle_id: "cycle-1", p_stage: "GROUP_CASE", p_quorum: 2 });

  for (const body of [
    { ...scope, applicationId: undefined },
    { ...scope, applicationId: " " },
    { ...scope, applicationId: 5 },
    { ...scope, stage: undefined },
    { ...scope, stage: "FINAL" },
    { ...scope, applyAll: true },
    { ...scope, applyAll: true, applicationId: null },
    { cycleId: "cycle-1", stage: "GROUP_CASE", applyAll: false },
  ]) refused("hash.apply_stage", body);
  assert.deepEqual(commands.get("hash.apply_stage")!.args?.(accepted("hash.apply_stage", scope)), { p_cycle_id: "cycle-1", p_stage: "GROUP_CASE", p_application_id: "one" });
  assert.deepEqual(commands.get("hash.apply_stage")!.args?.(accepted("hash.apply_stage", { cycleId: "cycle-1", stage: "GROUP_CASE", applyAll: true })), { p_cycle_id: "cycle-1", p_stage: "GROUP_CASE", p_application_id: null });
});

test("the presenting cursor takes an applicant or an explicit null", () => {
  assert.deepEqual(commands.get("hash.set_presenting")!.args?.(accepted("hash.set_presenting", { cycleId: "cycle-1", applicationId: null })), { p_cycle_id: "cycle-1", p_application_id: null });
  assert.deepEqual(commands.get("hash.set_presenting")!.args?.(accepted("hash.set_presenting", { cycleId: "cycle-1", applicationId: "one" })), { p_cycle_id: "cycle-1", p_application_id: "one" });
  refused("hash.set_presenting", { cycleId: "cycle-1" });
  refused("hash.set_presenting", { cycleId: "cycle-1", applicationId: 7 });
});

test("the application window needs offset-aware, ordered times and sends them as ISO", () => {
  const value = accepted("cycle.set_window", { cycleId: "cycle-1", opensAt: "2026-09-08T23:30:00.000Z", closesAt: "2026-09-11T15:00:00.000Z" });
  assert.deepEqual(commands.get("cycle.set_window")!.args?.(value), {
    p_cycle_id: "cycle-1", p_opens_at: "2026-09-08T23:30:00.000Z", p_closes_at: "2026-09-11T15:00:00.000Z",
  });
  refused("cycle.set_window", { cycleId: "cycle-1", opensAt: "2026-09-11T15:00:00.000Z", closesAt: "not-a-date" });
  refused("cycle.set_window", { cycleId: "cycle-1", opensAt: "2026-09-11T15:00:00.000Z", closesAt: "2026-09-08T23:30:00.000Z" });
  refused("cycle.set_window", { cycleId: "cycle-1", opensAt: "2026-09-08T18:00", closesAt: "2026-09-11T18:00" });
});

test("RSVP slots require offset-aware ordered times and a bounded integer capacity", () => {
  const base = { cycleId: "cycle-1", eventId: "event-1", startsAt: "2026-09-10T22:00:00.000Z", endsAt: "2026-09-10T22:30:00.000Z" };
  assert.deepEqual(commands.get("slot.create")!.args?.(accepted("slot.create", { ...base, capacity: 8 })), {
    p_cycle_id: "cycle-1", p_event_id: "event-1", p_starts_at: base.startsAt, p_ends_at: base.endsAt, p_capacity: 8,
  });
  assert.equal((accepted("slot.create", base) as { capacity: number }).capacity, 8);
  refused("slot.create", { ...base, startsAt: "2026-09-10T18:00", endsAt: "2026-09-10T18:30", capacity: 8 });
  refused("slot.create", { ...base, capacity: 8.5 });
  refused("slot.create", { ...base, capacity: 0 });
  refused("slot.create", { ...base, capacity: 81 });
  refused("slot.create", { ...base, endsAt: base.startsAt, capacity: 8 });
  refused("slot.create", { ...base, eventId: "", capacity: 8 });
});

test("advancing to Speed Dating takes between 1 and 200 distinct applicants", () => {
  const ids = (count: number) => Array.from({ length: count }, (_, index) => `app-${index}`);
  accepted("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: ids(1) });
  accepted("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: ids(200) });
  refused("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: [] });
  refused("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: ids(201) });
  refused("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: ["a", "a"] });
  refused("application.advance_speed_dating", { cycleId: "cycle-1", applicationIds: [5, null, ""] });
  refused("application.advance_speed_dating", { cycleId: "cycle-1" });
});

test("an application status must be a pipeline status; the committee rule lives in SQL", () => {
  accepted("application.set_status", { cycleId: "cycle-1", applicationId: "app-1", status: "ELIGIBLE" });
  // OFFERED is a real status the validator passes on: cmd_application_set_status refuses it for the committee.
  accepted("application.set_status", { cycleId: "cycle-1", applicationId: "app-1", status: "OFFERED" });
  refused("application.set_status", { cycleId: "cycle-1", applicationId: "app-1", status: "BOGUS" });
  refused("application.set_status", { cycleId: "cycle-1", status: "ELIGIBLE" });
});

test("memberships: roles, people and reasons are exact", () => {
  assert.deepEqual(commands.get("membership.set_role")!.args?.(accepted("membership.set_role", { cycleId: "cycle-1", userId: UUID_A.toUpperCase(), role: "BOARD" })), {
    p_cycle_id: "cycle-1", p_user_id: UUID_A, p_role: "BOARD",
  });
  refused("membership.set_role", { cycleId: "cycle-1", userId: UUID_A, role: "ROOT" });
  refused("membership.set_role", { cycleId: "cycle-1", userId: "not-a-uuid", role: "BOARD" });
  refused("membership.deactivate", { cycleId: "cycle-1", userId: UUID_A, reason: "   " });
  refused("membership.deactivate", { cycleId: "cycle-1", userId: UUID_A });
  refused("membership.restore", { cycleId: "cycle-1" });
  assert.deepEqual(accepted("membership.deactivate", { cycleId: "cycle-1", userId: UUID_A, reason: "  Left the club " }), { cycleId: "cycle-1", userId: UUID_A, reason: "Left the club" });
});

test("account creation enforces Clerk's 8-character password boundary and defaults an unknown role to MEMBER", () => {
  const body = { cycleId: "cycle-1", name: " Test Member ", email: " Member@Example.com ", password: "a".repeat(8), role: "OWNER" };
  assert.deepEqual(accepted("membership.provision", body), { cycleId: "cycle-1", name: "Test Member", email: "member@example.com", password: "a".repeat(8), role: "MEMBER" });
  const short = parse("membership.provision", { ...body, password: "a".repeat(7) });
  assert.equal(short.ok, false);
  assert.match(short.ok ? "" : short.error, /8/);
  refused("membership.provision", { ...body, password: "a".repeat(1025) });
  refused("membership.provision", { ...body, email: " " });
  refused("membership.provision", { ...body, name: "" });
  // An existing account may be given any role the router accepted, Owner included.
  assert.equal((accepted("membership.add_existing", { cycleId: "cycle-1", email: "A@B.co", role: "OWNER" }) as { role: string }).role, "OWNER");
  refused("membership.add_existing", { cycleId: "cycle-1", email: "a@b.co", role: "ROOT" });
});

test("rubric and question saves are shape-only; cloning needs a bounded name", () => {
  accepted("rubric.set_criteria", { cycleId: "cycle-1", roundId: "round-1", criteria: [] });
  refused("rubric.set_criteria", { cycleId: "cycle-1", roundId: "round-1", criteria: "x" });
  refused("rubric.set_criteria", { cycleId: "cycle-1", criteria: [] });
  accepted("cycle.set_questions", { cycleId: "cycle-1", questions: [] });
  refused("cycle.set_questions", { cycleId: "cycle-1", questions: {} });
  assert.deepEqual(accepted("cycle.clone", { cycleId: "cycle-1", name: "  Winter 2027 " }), { cycleId: "cycle-1", name: "Winter 2027" });
  refused("cycle.clone", { cycleId: "cycle-1", name: "  " });
  refused("cycle.clone", { cycleId: "cycle-1", name: "x".repeat(121) });
});

test("assignments and groups name their resources; the cycle id is only ever a claim", () => {
  assert.deepEqual(commands.get("assignment.assign")!.args?.(accepted("assignment.assign", { cycleId: "cycle-1", roundId: "r", applicationId: "a", evaluatorId: UUID_A })), {
    p_cycle_id: "cycle-1", p_round_id: "r", p_application_id: "a", p_evaluator_id: UUID_A,
  });
  refused("assignment.assign", { cycleId: "cycle-1", roundId: "r", applicationId: "a", evaluatorId: "x" });
  refused("assignment.reassign", { cycleId: "cycle-1", assignmentId: "as" });
  refused("assignment.unassign", { cycleId: "cycle-1" });
  accepted("group.form", { cycleId: "cycle-1" });
  refused("group.form", { cycleId: "cycle-1", groupSize: 2.5 });
  refused("group.assign", { cycleId: "cycle-1", groupId: "g" });
  refused("group.delete", { cycleId: "cycle-1" });
  refused("event.set_grading", { cycleId: "cycle-1", eventId: "e", enabled: "yes" });
  accepted("event.set_grading", { cycleId: "cycle-1", eventId: "e", enabled: false });
});

// ---------------------------------------------------------------- the handler

type Rpc = { fn: string; args: Record<string, unknown> };
function handler(rpc: (fn: string, args: Record<string, unknown>) => { data: unknown; error: { code?: string; message?: string; details?: string | null } | null }) {
  const calls: Rpc[] = [];
  const deps: CommandDeps = {
    currentUser: async () => ({ id: "owner-1" }),
    createClient: async () => ({
      rpc: (fn, args) => {
        calls.push({ fn, args });
        return Promise.resolve(rpc(fn, args));
      },
    }) as CommandRpcClient,
    checkRateLimitStatus: async () => "allowed",
  };
  return { handle: createCommandHandler(commands, deps), calls };
}
function post(name: string, body: unknown) {
  return [new Request(`http://localhost/api/cmd/${name}`, {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": KEY }, body: JSON.stringify(body),
  }), { name }] as const;
}

test("a command runs its cmd function with the client's key and the validated arguments", async () => {
  const { handle, calls } = handler(() => ({ data: { id: "membership-1" }, error: null }));
  const response = await handle(...post("membership.set_role", { cycleId: "cycle-1", userId: UUID_A, role: "PANEL", junk: "dropped" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, commandId: KEY, result: { id: "membership-1" } });
  assert.deepEqual(calls, [{ fn: "cmd_membership_set_role", args: { p_command_id: KEY, p_cycle_id: "cycle-1", p_user_id: UUID_A, p_role: "PANEL" } }]);
});

test("an invalid body never reaches the database", async () => {
  const { handle, calls } = handler(() => ({ data: {}, error: null }));
  const response = await handle(...post("hash.apply_stage", { cycleId: "cycle-1", stage: "GROUP_CASE", applyAll: true, applicationId: null }));
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("a refusal from the database is a 403, a closed rule is 422 with its message", async () => {
  const forbidden = handler(() => ({ data: null, error: { code: "42501", message: "forbidden" } }));
  assert.equal((await forbidden.handle(...post("group.delete", { cycleId: "cycle-1", groupId: "g" }))).status, 403);
  const rule = handler(() => ({ data: null, error: { code: "P0001", message: "Close the cycle first." } }));
  const response = await rule.handle(...post("group.delete", { cycleId: "cycle-1", groupId: "g" }));
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error, "Close the cycle first.");
});
