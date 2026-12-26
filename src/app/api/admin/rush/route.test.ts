import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const OWNER = {
  id: "owner-1", email: "owner@umich.edu", name: "Owner", active: true,
  memberships: [{ id: "m1", cycleId: "cycle-1", role: "OWNER", active: true, cycle: { id: "cycle-1", name: "Fall", status: "IN_PROCESS", createdAt: new Date() } }],
};
const BOARD = {
  ...OWNER, id: "board-1",
  memberships: [{ ...OWNER.memberships[0], id: "m2", role: "BOARD" }],
};
const PANEL = {
  ...OWNER, id: "panel-1",
  memberships: [{ ...OWNER.memberships[0], id: "m4", role: "PANEL" }],
};
const COMMITTEE = {
  ...OWNER, id: "committee-1",
  memberships: [{ ...OWNER.memberships[0], id: "m3", role: "RECRUITMENT_COMMITTEE" }],
};

function request(body: unknown) {
  return new NextRequest("http://localhost/api/admin/rush", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function route(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

function client(data: unknown = true) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return { calls, value: { rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { data, error: null }; } } };
}

const sealed = { applicationId: "one", total: 5, quorum: 4, outcome: "SEALED", yes: 0, no: 0, unsure: 0 };
const revealed = { ...sealed, outcome: "OFFER", yes: 3, no: 1, unsure: 1 };
const hashScope = { applicationId: "one", cycleId: "cycle-1", stage: "GROUP_CASE" };

test("the board opens, seals and reveals one applicant in independent scoped calls", async (t) => {
  const steps = [
    { action: "OPEN_HASH_BALLOT", rpc: "open_hash_ballot", data: true, response: { id: true } },
    { action: "SEAL_HASH_BALLOT", rpc: "seal_hash_ballot", data: { ...sealed, extra: "private data" }, response: { tally: sealed } },
    { action: "REVEAL_HASH_BALLOT", rpc: "reveal_hash_ballot", data: { ...revealed, voter: "private data" }, response: { tally: revealed } },
  ];
  let fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("ballot-flow");
  for (const step of steps) {
    fake = client(step.data);
    const response = await POST(request({ ...hashScope, action: step.action }));
    assert.equal(response.status, step.data === true ? 201 : 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), step.response);
    assert.deepEqual(fake.calls, [{ name: step.rpc, args: { target_application_id: "one", target_cycle_id: "cycle-1", expected_stage: "GROUP_CASE" } }]);
  }
});

test("a stale, malformed or prematurely revealed ballot is never a successful response", async (t) => {
  let fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("ballot-invalid");
  for (const [action, data] of [
    ["OPEN_HASH_BALLOT", revealed],
    ["SEAL_HASH_BALLOT", revealed],
    ["SEAL_HASH_BALLOT", { ...sealed, no: 1 }],
    ["REVEAL_HASH_BALLOT", sealed],
    ["REVEAL_HASH_BALLOT", { ...revealed, applicationId: "another" }],
    ["REVEAL_HASH_BALLOT", { ...revealed, total: 99 }],
  ]) {
    fake = client(data);
    const response = await POST(request({ ...hashScope, action }));
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /OFFER|yes|another/);
  }
});

test("panel controls are final-only and committee members cannot open, seal or reveal", async (t) => {
  let actor = PANEL;
  let fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => actor } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("ballot-roles");
  for (const action of ["OPEN_HASH_BALLOT", "SEAL_HASH_BALLOT", "REVEAL_HASH_BALLOT"]) {
    actor = PANEL;
    fake = client(action === "OPEN_HASH_BALLOT" ? true : action === "SEAL_HASH_BALLOT" ? sealed : revealed);
    assert.equal((await POST(request({ ...hashScope, action }))).status, 403);
    assert.equal((await POST(request({ ...hashScope, action, stage: "FINAL", cycleId: "other" }))).status, 403);
    assert.equal((await POST(request({ ...hashScope, action, stage: "FINAL" }))).ok, true);
    actor = COMMITTEE;
    assert.equal((await POST(request({ ...hashScope, action, stage: "FINAL" }))).status, 403);
    actor = BOARD;
    assert.equal((await POST(request({ ...hashScope, action, stage: "NOT_A_STAGE" }))).status, 400);
    assert.equal((await POST(request({ ...hashScope, action, applicationId: " " }))).status, 400);
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.calls[0].args.expected_stage, "FINAL");
  }
});

test("a malformed stage action can neither close voting nor turn a single result into a bulk write", async (t) => {
  const fake = client("IN_PROCESS");
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("ballot-exact-scope");
  const action = "APPLY_STAGE_HASH";
  for (const body of [
    { action: "SET_HASH_STAGE", cycleId: "cycle-1" },
    { action: "SET_HASH_STAGE", cycleId: "cycle-1", stage: "" },
    { ...hashScope, action, applicationId: undefined },
    { ...hashScope, action, applicationId: " " },
    { ...hashScope, action, applicationId: 5 },
    { ...hashScope, action, stage: undefined },
    { ...hashScope, action, stage: "FINAL" },
    { ...hashScope, action, applyAll: true },
    { ...hashScope, action, applyAll: true, applicationId: null },
  ]) assert.equal((await POST(request(body))).status, 400);
  assert.equal(fake.calls.length, 0);
  assert.equal((await POST(request({ ...hashScope, action }))).status, 201);
  assert.equal((await POST(request({ action, cycleId: "cycle-1", stage: "GROUP_CASE", applyAll: true }))).status, 201);
  assert.equal((await POST(request({ action: "SET_HASH_STAGE", cycleId: "cycle-1", stage: null }))).status, 201);
  assert.deepEqual(fake.calls, [
    { name: "apply_stage_hash_result", args: { target_application_id: "one", expected_cycle_id: "cycle-1", expected_stage: "GROUP_CASE" } },
    { name: "apply_stage_hash_results", args: { target_cycle_id: "cycle-1", expected_stage: "GROUP_CASE" } },
    { name: "close_hash_stage", args: { target_cycle_id: "cycle-1" } },
  ]);
});

test("admin account creation enforces Clerk's 8-character password boundary", async (t) => {
  const fake = client("membership-id");
  const createdPasswords: string[] = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    rpc: async () => ({ data: "app-user-1", error: null }),
  }) } });
  t.mock.module("@/lib/env", { namedExports: {
    requireClerkIssuer: () => "https://test.clerk.accounts.dev",
    requireEnv: () => "sk_test",
  } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
    createUser: async ({ password }: { password: string }) => {
      createdPasswords.push(password);
      return { id: "user_clerk" };
    },
    deleteUser: async () => undefined,
  } }) } });
  const { POST } = await route("clerk-password-boundary");

  const tooShort = await POST(request({
    action: "ADD_USER",
    cycleId: "cycle-1",
    name: "Test Member",
    email: "member@example.com",
    password: "a".repeat(7),
    role: "MEMBER",
  }));
  assert.equal(tooShort.status, 400);
  assert.match((await tooShort.json()).error, /8/);
  assert.deepEqual(createdPasswords, []);

  const accepted = await POST(request({
    action: "ADD_USER",
    cycleId: "cycle-1",
    name: "Test Member",
    email: "member@example.com",
    password: "a".repeat(8),
    role: "MEMBER",
  }));
  assert.equal(accepted.status, 201);
  assert.deepEqual(createdPasswords, ["a".repeat(8)]);
});

test("owner can deactivate a cycle membership with an audit reason", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("deactivate");
  const response = await POST(request({ action: "DEACTIVATE_MEMBERSHIP", cycleId: "cycle-1", userId: "member-1", reason: "Left the club" }));
  assert.equal(response.status, 201);
  assert.deepEqual(fake.calls, [{ name: "deactivate_cycle_membership", args: { target_user_id: "member-1", target_cycle_id: "cycle-1", revocation_reason: "Left the club" } }]);
});

test("board cannot deactivate a membership", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => { throw new Error("not called"); } } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("deactivate-forbidden");
  const response = await POST(request({ action: "DEACTIVATE_MEMBERSHIP", cycleId: "cycle-1", userId: "member-1", reason: "Left" }));
  assert.equal(response.status, 403);
});

test("board can unassign an untouched evaluator assignment", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("unassign");
  const response = await POST(request({ action: "UNASSIGN", cycleId: "cycle-1", assignmentId: "assignment-1" }));
  assert.equal(response.status, 201);
  assert.deepEqual(fake.calls, [{ name: "unassign_evaluator", args: { target_assignment_id: "assignment-1" } }]);
});

test("board can atomically advance a distinct applicant cohort to Speed Dating", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("advance-speed-dating");
  const response = await POST(request({
    action: "ADVANCE_SPEED_DATING",
    cycleId: "cycle-1",
    applicationIds: ["application-1", "application-2"],
  }));
  assert.equal(response.status, 201);
  assert.deepEqual(fake.calls, [{
    name: "advance_to_speed_dating",
    args: { target_cycle_id: "cycle-1", target_application_ids: ["application-1", "application-2"] },
  }]);
});

test("board can form Group Case teams of a chosen size", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("form-groups");
  const response = await POST(request({ action: "FORM_GROUPS", cycleId: "cycle-1", groupSize: 4 }));
  assert.equal(response.status, 201);
  assert.deepEqual(fake.calls, [{ name: "form_case_groups", args: { target_cycle_id: "cycle-1", group_size: 4 } }]);
});

test("panel cannot form Group Case teams", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => PANEL } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("form-groups-forbidden");
  const forbidden = await POST(request({ action: "FORM_GROUPS", cycleId: "cycle-1" }));
  assert.equal(forbidden.status, 403);
  assert.equal(fake.calls.length, 0);
});

test("committee cannot advance applicants", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => COMMITTEE } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("advance-speed-dating-forbidden");
  const forbidden = await POST(request({ action: "ADVANCE_SPEED_DATING", cycleId: "cycle-1", applicationIds: ["application-1"] }));
  assert.equal(forbidden.status, 403);
  assert.equal(fake.calls.length, 0);
});

test("reassignment requires both assignment and replacement evaluator", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("reassign-invalid");
  const response = await POST(request({ action: "REASSIGN", cycleId: "cycle-1", assignmentId: "assignment-1" }));
  assert.equal(response.status, 400);
  assert.equal(fake.calls.length, 0);
});

test("board can set a validated application window through the audited RPC", async (t) => {
  const expectedRevision = "1".repeat(64);
  const receipt = { cycleId: "cycle-1", action: "SET_CYCLE_WINDOW", status: "OPEN", previousRevision: expectedRevision, revision: "2".repeat(64) };
  const fake = client(receipt);
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("cycle-window");
  const response = await POST(request({
    action: "SET_CYCLE_WINDOW", expectedRevision,
    cycleId: "cycle-1",
    opensAt: "2026-09-08T23:30:00.000Z",
    closesAt: "2026-09-11T15:00:00.000Z",
  }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, ...receipt });
  assert.deepEqual(fake.calls, [{
    name: "save_cycle_settings",
    args: {
      target_cycle_id: "cycle-1", expected_revision: expectedRevision,
      change: { action: "SET_CYCLE_WINDOW", opensAt: "2026-09-08T23:30:00.000Z", closesAt: "2026-09-11T15:00:00.000Z" },
    },
  }]);
});

test("application window rejects malformed or reversed dates before the RPC", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("cycle-window-invalid");
  const response = await POST(request({
    action: "SET_CYCLE_WINDOW", expectedRevision: "1".repeat(64),
    cycleId: "cycle-1",
    opensAt: "2026-09-11T15:00:00.000Z",
    closesAt: "not-a-date",
  }));
  assert.equal(response.status, 400);
  assert.equal(fake.calls.length, 0);
});

test("RSVP slots require offset-aware ordered times and a bounded integer capacity", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("slot-boundary");

  const offsetless = await POST(request({
    action: "CREATE_SLOT",
    cycleId: "cycle-1",
    eventId: "event-1",
    startsAt: "2026-09-10T18:00",
    endsAt: "2026-09-10T18:30",
    capacity: 8,
  }));
  assert.equal(offsetless.status, 400);

  const fractionalCapacity = await POST(request({
    action: "CREATE_SLOT",
    cycleId: "cycle-1",
    eventId: "event-1",
    startsAt: "2026-09-10T22:00:00.000Z",
    endsAt: "2026-09-10T22:30:00.000Z",
    capacity: 8.5,
  }));
  assert.equal(fractionalCapacity.status, 400);
  assert.equal(fake.calls.length, 0);

  const accepted = await POST(request({
    action: "CREATE_SLOT",
    cycleId: "cycle-1",
    eventId: "event-1",
    startsAt: "2026-09-10T22:00:00.000Z",
    endsAt: "2026-09-10T22:30:00.000Z",
    capacity: 8,
  }));
  assert.equal(accepted.status, 201);
  assert.deepEqual(fake.calls, [{
    name: "create_event_slot",
    args: {
      target_event_id: "event-1",
      slot_starts_at: "2026-09-10T22:00:00.000Z",
      slot_ends_at: "2026-09-10T22:30:00.000Z",
      slot_capacity: 8,
    },
  }]);
});

test("a rejected membership grant preserves linked access and records restricted recovery", async (t) => {
  const deleted: string[] = [];
  const incidents: Record<string, unknown>[] = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async () => ({ data: null, error: { code: "42501", message: "denied" } }),
  }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    rpc: async () => ({ data: "app-user-1", error: null }),
    from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { incidents.push(row); return { error: null }; } }; },
  }) } });
  t.mock.module("@/lib/env", { namedExports: {
    requireClerkIssuer: () => "https://test.clerk.accounts.dev",
    requireEnv: () => "sk_test",
  } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
    createUser: async () => ({ id: "user_clerk" }),
    deleteUser: async (id: string) => { deleted.push(id); },
  } }) } });
  const { POST } = await route("grant-rejected");
  const response = await POST(request({
    action: "ADD_USER", cycleId: "cycle-1", name: "Test Member",
    email: "member@example.com", password: "a".repeat(8), role: "MEMBER",
  }));
  assert.equal(response.status, 500);
  const payload = await response.json();
  assert.match(payload.error, /owner review/);
  assert.match(payload.incidentId, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(payload), /member@example\.com|user_clerk|unreachable/);
  assert.deepEqual(deleted, []);
  assert.equal(payload.remediationRecorded, true);
  assert.equal(incidents[0].email, "member@example.com");
  assert.equal(incidents[0].phase, "MEMBERSHIP_GRANT");
  assert.equal(incidents[0].clerk_user_id, "user_clerk");
  assert.equal(incidents[0].app_user_id, "app-user-1");
  assert.equal(incidents[0].clerk_cleanup_failed, false);
});

test("an uncertain membership grant preserves accounts for reconciliation", async (t) => {
  const deleted: string[] = [];
  const incidents: Record<string, unknown>[] = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async () => { throw new Error("acknowledgement lost"); },
  }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    rpc: async () => ({ data: "app-user-1", error: null }),
    from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { incidents.push(row); return { error: null }; } }; },
  }) } });
  t.mock.module("@/lib/env", { namedExports: {
    requireClerkIssuer: () => "https://test.clerk.accounts.dev",
    requireEnv: () => "sk_test",
  } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
    createUser: async () => ({ id: "user_clerk" }),
    deleteUser: async (id: string) => { deleted.push(id); },
  } }) } });
  const { POST } = await route("grant-unknown");
  const response = await POST(request({
    action: "ADD_USER", cycleId: "cycle-1", name: "Test Member",
    email: "member@example.com", password: "a".repeat(8), role: "MEMBER",
  }));
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /owner review/);
  assert.deepEqual(deleted, []);
  assert.deepEqual(incidents.map((incident) => incident.phase), ["MEMBERSHIP_GRANT"]);
});

test("a failed Clerk rollback after ensure_external_identity uses an incident reference", async (t) => {
  const fake = client();
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    rpc: async () => ({ data: null, error: { code: "23505", message: "duplicate identity" } }),
    from: () => { throw new Error("not called"); },
  }) } });
  t.mock.module("@/lib/env", { namedExports: {
    requireClerkIssuer: () => "https://test.clerk.accounts.dev",
    requireEnv: () => "sk_test",
  } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
    createUser: async () => ({ id: "user_clerk" }),
    deleteUser: async () => { throw new Error("clerk unreachable"); },
  } }) } });
  const { POST } = await route("identity-rollback-failed");
  const response = await POST(request({
    action: "ADD_USER", cycleId: "cycle-1", name: "Test Member",
    email: "member@example.com", password: "a".repeat(8), role: "MEMBER",
  }));
  assert.equal(response.status, 500);
  const payload = await response.json();
  assert.match(payload.error, /owner review/);
  assert.match(payload.incidentId, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(payload), /member@example\.com|user_clerk|unreachable/);
  assert.equal(fake.calls.length, 0);
});

for (const scenario of ["create-unknown", "create-rejected", "identity-unknown", "identity-empty", "identity-denied-clean", "identity-connection", "identity-completion-unknown"] as const) {
  test(`account provisioning handles ${scenario} without unsafe cleanup or identity logs`, async (t) => {
    const stored: Record<string, unknown>[] = [];
    const deleted: string[] = [];
    const logs: unknown[][] = [];
    let grants = 0;
    t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
    t.mock.method(console, "warn", (...args: unknown[]) => { logs.push(args); });
    t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async () => { grants += 1; return { data: "membership", error: null }; } }) } });
    t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
      rpc: async () => {
        if (scenario === "identity-connection" || scenario === "identity-completion-unknown") return { data: null, error: { code: scenario === "identity-connection" ? "08006" : "40003", message: "private-token uncertain commit" } };
        if (scenario === "identity-unknown") throw new Error("private-token provider failed private@example.invalid");
        if (scenario === "identity-denied-clean") return { data: null, error: { code: "23505", message: "private-token private@example.invalid" } };
        return { data: null, error: null };
      },
      from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { stored.push(row); return { error: null }; } }; },
    }) } });
    t.mock.module("@/lib/env", { namedExports: { requireClerkIssuer: () => "https://test.clerk.accounts.dev", requireEnv: () => "sk_test" } });
    t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
      createUser: async () => {
        if (scenario === "create-unknown") throw new Error("private-token private@example.invalid");
        if (scenario === "create-rejected") throw { status: 422, message: "private-token private@example.invalid" };
        return { id: "private-clerk-id" };
      },
      deleteUser: async (id: string) => { deleted.push(id); },
    } }) } });
    const { POST } = await route(scenario);
    const response = await POST(request({ action: "ADD_USER", cycleId: "cycle-1", name: "Private Name", email: "private@example.invalid", password: "private-password", role: "MEMBER" }));
    assert.equal(response.status, scenario === "create-rejected" ? 409 : 500);
    const result = await response.json();
    assert.doesNotMatch(JSON.stringify(result), /private@example|private-clerk|private-password|private-token|Private Name/);
    assert.doesNotMatch(JSON.stringify(logs), /private@example|private-clerk|private-password|private-token|Private Name/);
    assert.equal(grants, 0);
    if (scenario === "create-rejected" || scenario === "identity-denied-clean") assert.equal(stored.length, 0);
    else {
      assert.equal(stored.length, 1);
      assert.equal(stored[0].phase, scenario === "create-unknown" ? "CREATE_ACCOUNT" : "IDENTITY_LINK");
      assert.equal(result.remediationRecorded, true);
    }
    assert.deepEqual(deleted, scenario === "identity-denied-clean" ? ["private-clerk-id"] : []);
  });
}

for (const scenario of ["identity-unknown", "identity-error", "identity-missing", "grant-unknown", "grant-error", "grant-missing", "incident-store-failed", "success"] as const) {
  test(`existing account ${scenario} records opaque recovery without destructive compensation`, async (t) => {
    const incidents: Record<string, unknown>[] = [];
    const logs: unknown[][] = [];
    let grants = 0;
    let deletes = 0;
    t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
    t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
    t.mock.module("@/lib/env", { namedExports: { requireClerkIssuer: () => "https://test.clerk.accounts.dev", requireEnv: () => "sk_test" } });
    t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: {
      getUserList: async () => ({ data: [{ id: "private-existing-clerk", firstName: "Private", lastName: "Person", username: null, externalId: null, emailAddresses: [{ emailAddress: "private@example.invalid" }] }] }),
      deleteUser: async () => { deletes += 1; },
    } }) } });
    t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
      rpc: async () => {
        if (scenario === "identity-unknown") throw new Error("private-provider-token");
        if (scenario === "identity-error") return { data: null, error: { code: "57014", message: "private-provider-token" } };
        return { data: scenario === "identity-missing" ? null : "00000000-0000-4000-8000-000000000111", error: null };
      },
      from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { incidents.push(row); if (scenario === "incident-store-failed") throw new Error("private@example.invalid"); return { error: null }; } }; },
    }) } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async (name: string) => {
      assert.equal(name, "grant_membership"); grants += 1;
      if (scenario === "grant-unknown") throw new Error("private-provider-token");
      return { data: scenario === "grant-missing" ? null : "membership-id", error: scenario === "success" || scenario === "grant-missing" ? null : { code: "57014", message: "private-provider-token" } };
    } }) } });
    const { POST } = await route(`existing-${scenario}`);
    const response = await POST(request({ action: "ADD_EXISTING_USER", cycleId: "cycle-1", email: "private@example.invalid", role: "MEMBER" }));
    assert.equal(response.status, scenario === "success" ? 201 : 500);
    const result = await response.json();
    if (scenario === "success") {
      assert.equal(result.id, "membership-id");
      assert.equal(incidents.length, 0); assert.equal(grants, 1); assert.equal(deletes, 0);
      return;
    }
    assert.equal(result.remediationRecorded, scenario !== "incident-store-failed");
    assert.match(result.incidentId, /^[0-9a-f-]{36}$/);
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0]?.phase, scenario.startsWith("identity") ? "IDENTITY_LINK" : "MEMBERSHIP_GRANT");
    assert.equal(grants, scenario.startsWith("identity") ? 0 : 1);
    assert.equal(deletes, 0);
    assert.doesNotMatch(JSON.stringify(result), /private@example|private-existing|private-provider|Private Person|000000000111/);
    assert.doesNotMatch(JSON.stringify(logs), /private@example|private-existing|private-provider|Private Person|000000000111/);
  });
}

test("new account missing membership receipt preserves partial access and records recovery", async (t) => {
  const incidents: Record<string, unknown>[] = [];
  let deletes = 0;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/env", { namedExports: { requireClerkIssuer: () => "https://test.clerk.accounts.dev", requireEnv: () => "sk_test" } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: { createUser: async () => ({ id: "synthetic-clerk" }), deleteUser: async () => { deletes += 1; } } }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    rpc: async () => ({ data: "00000000-0000-4000-8000-000000000111", error: null }),
    from: () => ({ insert: async (row: Record<string, unknown>) => { incidents.push(row); return { error: null }; } }),
  }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async () => ({ data: null, error: null }) }) } });
  const { POST } = await route("new-empty-membership-receipt");
  const response = await POST(request({ action: "ADD_USER", cycleId: "cycle-1", email: "synthetic@example.invalid", name: "Synthetic Person", password: "synthetic-password", role: "MEMBER" }));
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.equal(body.remediationRecorded, true);
  assert.equal(incidents[0]?.phase, "MEMBERSHIP_GRANT");
  assert.equal(deletes, 0);
  assert.doesNotMatch(JSON.stringify(body), /synthetic@example|synthetic-password|synthetic-clerk/);
});

for (const acknowledgement of ["new-text-rubric-id", null, "", { ok: true }]) {
  test(`rubric save acknowledges the authorized target only with an actual rubric ID: ${JSON.stringify(acknowledgement)}`, async (t) => {
    const fake = client(acknowledgement);
    t.mock.module("server-only", { namedExports: {} });
    t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({}) } });
    t.mock.module("@/lib/env", { namedExports: { requireClerkIssuer: () => "https://test.clerk.accounts.dev", requireEnv: () => "sk_test" } });
    t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
    const { POST } = await route(`rubric-receipt-${JSON.stringify(acknowledgement)}`);
    const response = await POST(request({ action: "SET_RUBRIC_CRITERIA", cycleId: "cycle-1", roundId: "round-1", criteria: [] }));
    assert.deepEqual(fake.calls, [{ name: "set_rubric_criteria", args: { target_round_id: "round-1", criteria: [] } }]);
    if (typeof acknowledgement === "string" && acknowledgement) {
      assert.equal(response.status, 201);
      assert.deepEqual(await response.json(), { id: acknowledgement, roundId: "round-1" });
    } else {
      assert.equal(response.status, 500);
      assert.match((await response.json()).error, /may already be saved/);
    }
  });
}

test("only a cycle owner can grant Board access", async (t) => {
  let actor = BOARD;
  const fake = client("membership-1");
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => actor } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("not called"); } } });
  const { POST } = await route("board-assignment");
  const change = { action: "SET_MEMBER_ROLE", cycleId: "cycle-1", userId: "synthetic-1", role: "BOARD" };

  assert.equal((await POST(request(change))).status, 403);
  assert.deepEqual(fake.calls, []);

  actor = OWNER;
  assert.equal((await POST(request(change))).status, 201);
  assert.deepEqual(fake.calls, [{
    name: "set_membership_role",
    args: { target_user_id: "synthetic-1", target_cycle_id: "cycle-1", target_role: "BOARD" },
  }]);
});

test("a manual move locks the reviewed stage in the selected cycle and validates the receipt", async (t) => {
  const receipt = { cycleId: "cycle-1", applicationId: "one", previousStatus: "SUBMITTED", status: "ELIGIBLE" };
  const fake = client(receipt);
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("unused"); } } });
  const { POST } = await route("manual-move");
  const change = { action: "SET_APPLICATION_STATUS", cycleId: "cycle-1", applicationId: "one", expectedStatus: "SUBMITTED", status: "ELIGIBLE" };
  for (const extra of [{ expectedStatus: null }, { applicationId: null }, { expectedStatus: "GROUP_CASE" },
    { expectedStatus: "ELIGIBLE", status: "INVITED" }, { status: "OFFERED" }]) {
    assert.equal((await POST(request({ ...change, ...extra }))).status, 400);
  }
  assert.equal((await POST(request({ ...change, cycleId: "cycle-2" }))).status, 403);
  assert.equal((await POST(request({ ...change, action: "ADVANCE_SPEED_DATING", applicationIds: ["one", null] }))).status, 400);
  assert.deepEqual(fake.calls, []);
  const saved = await POST(request(change));
  assert.deepEqual(await saved.json(), { ok: true, action: change.action, ...receipt });
  assert.deepEqual(fake.calls, [{ name: "move_application_stage", args: {
    target_cycle_id: "cycle-1", target_application_id: "one", expected_status: "SUBMITTED", next_status: "ELIGIBLE",
  } }]);
  receipt.applicationId = "other";
  assert.equal((await POST(request(change))).status, 502);
});

const review = {
  roundId: "group-case", roundStatus: "ACTIVE", checkedAt: "2026-12-19T21:00:00Z", applicants: 3,
  applicantsReady: 1, applicantsIncomplete: 2, submittedEvaluations: 5, validEvaluations: 3, openAssignments: 2,
};
const freeze = { action: "SET_ROUND_STATUS", cycleId: "cycle-1", roundId: review.roundId, expectedStatus: "ACTIVE", status: "FROZEN", review };

test("closing grading requires a fresh, scoped review and checks the exact receipt", async (t) => {
  const receipt = { cycleId: freeze.cycleId, roundId: review.roundId, previousStatus: "ACTIVE", status: "FROZEN" };
  const fake = client(receipt);
  let actor = COMMITTEE;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => actor } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fake.value } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("privileged client") } });
  const { POST } = await route("verified-round");
  assert.equal((await POST(request(freeze))).status, 403);
  actor = BOARD;
  for (const change of [{ review: null }, { roundId: "other" }, { review: { ...review, applicantsReady: 5 } },
    { expectedStatus: "PUBLISHED" }, { review: { ...review, roundStatus: "PUBLISHED" } }, { expectedStatus: null }]) {
    assert.equal((await POST(request({ ...freeze, ...change }))).status, 400);
  }
  assert.equal(fake.calls.length, 0);
  const response = await POST(request({ ...freeze, review: { ...review, name: "not sent to RPC" } }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, action: freeze.action, ...receipt });
  assert.deepEqual(fake.calls, [{ name: "set_reviewed_round_status", args: {
    target_cycle_id: "cycle-1", target_round_id: review.roundId, expected_status: "ACTIVE", next_status: "FROZEN", reviewed_coverage: review,
  } }]);
  receipt.cycleId = "other";
  assert.equal((await POST(request(freeze))).status, 502);
});

test("a grading change after review requires another confirmation", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => BOARD } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async () => ({ data: null, error: { code: "55000", message: "private detail" } }),
  }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("privileged client") } });
  const { POST } = await route("stale-round");
  const response = await POST(request(freeze));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Review the latest counts/);
});

test("a changed settings revision requires review and preserves the existing prompts", async (t) => {
  let calls = 0;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("privileged client") } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string) => {
      calls += 1;
      assert.equal(name, "save_cycle_settings");
      return { data: null, error: { code: "55000", message: "cycle settings changed" } };
    },
  }) } });
  const { POST } = await route("settings-stale");
  for (const change of [{ action: "SET_CYCLE_STATUS", status: "OPEN" }, { action: "SET_APPLICATION_QUESTIONS", questions: [] }]) {
    const base = { ...change, cycleId: "cycle-1" };
    assert.equal((await POST(request(base))).status, 400);
    const response = await POST(request({ ...base, expectedRevision: "1".repeat(64) }));
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /Copy any unsaved edits/);
  }
  assert.equal(calls, 2);
});
