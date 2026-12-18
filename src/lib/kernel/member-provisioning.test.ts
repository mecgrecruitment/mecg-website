import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createCommandHandler, type CommandRpcClient } from "./command.ts";
import { commands } from "./registry.ts";

// Account provisioning reaches Clerk, so it runs as `prepare`/`settle` around the
// database command. These are the old router's partial-failure rules: preserve linked
// access, never delete to undo, record an opaque incident, and keep every email, id and
// provider message out of responses and logs.

const KEY = "33333333-3333-4333-8333-333333333333";
type RpcOutcome = { data: unknown; error: { code?: string; message?: string } | null };

function run(
  name: "membership.provision" | "membership.add_existing",
  body: Record<string, unknown>,
  grant: () => RpcOutcome | Promise<RpcOutcome>,
  { mayManage = true }: { mayManage?: boolean } = {},
) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const handle = createCommandHandler(commands, {
    currentUser: async () => ({ id: "owner-1" }),
    createClient: async () => ({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        if (fn === "authz_has") return { data: mayManage, error: null };
        return grant();
      },
    }) as CommandRpcClient,
    checkRateLimitStatus: async () => "allowed",
  });
  const request = new Request(`http://localhost/api/cmd/${name}`, {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": KEY }, body: JSON.stringify({ cycleId: "cycle-1", ...body }),
  });
  return { calls, response: handle(request, { name }) };
}

type Providers = { admin: () => Record<string, unknown>; clerk: () => Record<string, unknown> };
const mocked = new WeakSet<object>();
let providers: Providers;
// Registers the module mocks once per test; a test may swap providers between runs.
function mockProviders(t: TestContext, options: Providers) {
  providers = options;
  if (mocked.has(t)) return;
  mocked.add(t);
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/env", { namedExports: { requireClerkIssuer: () => "https://test.clerk.accounts.dev", requireEnv: () => "sk_test" } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => providers.admin() } });
  t.mock.module("@clerk/backend", { namedExports: { createClerkClient: () => ({ users: providers.clerk() }) } });
}

const newAccount = { name: "Test Member", email: "member@example.com", password: "a".repeat(8), role: "MEMBER" };

test("a refused owner never reaches Clerk", async (t) => {
  mockProviders(t, { admin: () => { throw new Error("not called"); }, clerk: () => { throw new Error("not called"); } });
  const { response, calls } = run("membership.provision", newAccount, () => ({ data: { id: "m" }, error: null }), { mayManage: false });
  assert.equal((await response).status, 403);
  assert.deepEqual(calls.map((call) => call.fn), ["authz_has"]);
  assert.deepEqual(calls[0].args, { p_capability: "MANAGE_MEMBERSHIPS", p_cycle: "cycle-1" });
});

test("a new account is created, linked and granted through the command", async (t) => {
  const created: string[] = [];
  mockProviders(t, {
    admin: () => ({ rpc: async () => ({ data: "app-user-1", error: null }) }),
    clerk: () => ({ createUser: async ({ password }: { password: string }) => { created.push(password); return { id: "user_clerk" }; } }),
  });
  const { response, calls } = run("membership.provision", newAccount, () => ({ data: { id: "membership-id" }, error: null }));
  const result = await response;
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).result, { id: "membership-id" });
  assert.deepEqual(created, ["a".repeat(8)]);
  assert.deepEqual(calls[1], { fn: "cmd_membership_grant", args: { p_command_id: KEY, p_cycle_id: "cycle-1", p_role: "MEMBER", p_user_id: "app-user-1" } });
});

test("a rejected grant preserves linked access and records restricted recovery", async (t) => {
  const deleted: string[] = [];
  const incidents: Record<string, unknown>[] = [];
  mockProviders(t, {
    admin: () => ({
      rpc: async () => ({ data: "app-user-1", error: null }),
      from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { incidents.push(row); return { error: null }; } }; },
    }),
    clerk: () => ({ createUser: async () => ({ id: "user_clerk" }), deleteUser: async (id: string) => { deleted.push(id); } }),
  });
  const { response } = run("membership.provision", newAccount, () => ({ data: null, error: { code: "42501", message: "denied" } }));
  const result = await response;
  assert.equal(result.status, 500);
  const payload = await result.json();
  assert.match(payload.error, /owner review/);
  assert.match(payload.incidentId, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(payload), /member@example\.com|user_clerk|denied/);
  assert.deepEqual(deleted, []);
  assert.equal(incidents[0].phase, "MEMBERSHIP_GRANT");
  assert.equal(incidents[0].clerk_user_id, "user_clerk");
  assert.equal(incidents[0].app_user_id, "app-user-1");
  assert.equal(incidents[0].requested_by, "owner-1");
});

test("an unacknowledged grant, or an acknowledgement with no membership id, preserves the accounts", async (t) => {
  for (const grant of [
    () => { throw new Error("acknowledgement lost"); },
    () => ({ data: null, error: null }),
    () => ({ data: {}, error: null }),
    () => ({ data: { id: "  " }, error: null }),
  ]) {
    const deleted: string[] = [];
    const incidents: Record<string, unknown>[] = [];
    mockProviders(t, {
      admin: () => ({ rpc: async () => ({ data: "app-user-1", error: null }), from: () => ({ insert: async (row: Record<string, unknown>) => { incidents.push(row); return { error: null }; } }) }),
      clerk: () => ({ createUser: async () => ({ id: "synthetic-clerk" }), deleteUser: async (id: string) => { deleted.push(id); } }),
    });
    const { response } = run("membership.provision", newAccount, grant);
    const result = await response;
    assert.equal(result.status, 500);
    const payload = await result.json();
    assert.match(payload.error, /owner review/);
    assert.equal(incidents[0]?.phase, "MEMBERSHIP_GRANT");
    assert.deepEqual(deleted, []);
    assert.doesNotMatch(JSON.stringify(payload), /member@example|synthetic-clerk|acknowledgement/);
  }
});

for (const scenario of ["create-unknown", "create-rejected", "identity-unknown", "identity-empty", "identity-denied-clean", "identity-connection", "identity-completion-unknown"] as const) {
  test(`account provisioning handles ${scenario} without unsafe cleanup or identity logs`, async (t) => {
    const stored: Record<string, unknown>[] = [];
    const deleted: string[] = [];
    const logs: unknown[][] = [];
    let grants = 0;
    t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
    t.mock.method(console, "warn", (...args: unknown[]) => { logs.push(args); });
    mockProviders(t, {
      admin: () => ({
        rpc: async () => {
          if (scenario === "identity-connection" || scenario === "identity-completion-unknown") return { data: null, error: { code: scenario === "identity-connection" ? "08006" : "40003", message: "private-token uncertain commit" } };
          if (scenario === "identity-unknown") throw new Error("private-token provider failed private@example.invalid");
          if (scenario === "identity-denied-clean") return { data: null, error: { code: "23505", message: "private-token private@example.invalid" } };
          return { data: null, error: null };
        },
        from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { stored.push(row); return { error: null }; } }; },
      }),
      clerk: () => ({
        createUser: async () => {
          if (scenario === "create-unknown") throw new Error("private-token private@example.invalid");
          if (scenario === "create-rejected") throw { status: 422, message: "private-token private@example.invalid" };
          return { id: "private-clerk-id" };
        },
        deleteUser: async (id: string) => { deleted.push(id); },
      }),
    });
    const { response } = run("membership.provision", { ...newAccount, name: "Private Name", email: "private@example.invalid", password: "private-password" }, () => { grants += 1; return { data: { id: "membership" }, error: null }; });
    const result = await response;
    assert.equal(result.status, scenario === "create-rejected" ? 409 : 500);
    const body = await result.json();
    assert.doesNotMatch(JSON.stringify(body), /private@example|private-clerk|private-password|private-token|Private Name/);
    assert.doesNotMatch(JSON.stringify(logs), /private@example|private-clerk|private-password|private-token|Private Name/);
    assert.equal(grants, 0);
    if (scenario === "create-rejected" || scenario === "identity-denied-clean") assert.equal(stored.length, 0);
    else {
      assert.equal(stored.length, 1);
      assert.equal(stored[0].phase, scenario === "create-unknown" ? "CREATE_ACCOUNT" : "IDENTITY_LINK");
      assert.equal(body.remediationRecorded, true);
    }
    assert.deepEqual(deleted, scenario === "identity-denied-clean" ? ["private-clerk-id"] : []);
  });
}

test("a failed Clerk rollback after ensure_external_identity uses an incident reference", async (t) => {
  mockProviders(t, {
    admin: () => ({ rpc: async () => ({ data: null, error: { code: "23505", message: "duplicate identity" } }), from: () => ({ insert: async () => ({ error: null }) }) }),
    clerk: () => ({ createUser: async () => ({ id: "user_clerk" }), deleteUser: async () => { throw new Error("clerk unreachable"); } }),
  });
  const { response, calls } = run("membership.provision", newAccount, () => ({ data: { id: "membership" }, error: null }));
  const result = await response;
  assert.equal(result.status, 500);
  const payload = await result.json();
  assert.match(payload.error, /owner review/);
  assert.match(payload.incidentId, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(payload), /member@example\.com|user_clerk|unreachable/);
  assert.deepEqual(calls.map((call) => call.fn), ["authz_has"]);
});

const existingAccount = { email: "private@example.invalid", role: "MEMBER" };
for (const scenario of ["identity-unknown", "identity-error", "identity-missing", "grant-unknown", "grant-error", "grant-missing", "incident-store-failed", "success"] as const) {
  test(`existing account ${scenario} records opaque recovery without destructive compensation`, async (t) => {
    const incidents: Record<string, unknown>[] = [];
    const logs: unknown[][] = [];
    let deletes = 0;
    t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
    mockProviders(t, {
      admin: () => ({
        rpc: async () => {
          if (scenario === "identity-unknown") throw new Error("private-provider-token");
          if (scenario === "identity-error") return { data: null, error: { code: "57014", message: "private-provider-token" } };
          return { data: scenario === "identity-missing" ? null : "00000000-0000-4000-8000-000000000111", error: null };
        },
        from: (table: string) => { assert.equal(table, "provisioning_incidents"); return { insert: async (row: Record<string, unknown>) => { incidents.push(row); if (scenario === "incident-store-failed") throw new Error("private@example.invalid"); return { error: null }; } }; },
      }),
      clerk: () => ({
        getUserList: async () => ({ data: [{ id: "private-existing-clerk", firstName: "Private", lastName: "Person", username: null, externalId: null, emailAddresses: [{ emailAddress: "private@example.invalid" }] }] }),
        deleteUser: async () => { deletes += 1; },
      }),
    });
    let grants = 0;
    const { response } = run("membership.add_existing", existingAccount, () => {
      grants += 1;
      if (scenario === "grant-unknown") throw new Error("private-provider-token");
      if (scenario === "grant-missing") return { data: { id: "" }, error: null };
      if (scenario === "success") return { data: { id: "membership-id" }, error: null };
      return { data: null, error: { code: "57014", message: "private-provider-token" } };
    });
    const result = await response;
    assert.equal(result.status, scenario === "success" ? 200 : 500);
    const body = await result.json();
    if (scenario === "success") {
      assert.deepEqual(body.result, { id: "membership-id" });
      assert.equal(incidents.length, 0);
      assert.equal(grants, 1);
      assert.equal(deletes, 0);
      return;
    }
    assert.equal(body.remediationRecorded, scenario !== "incident-store-failed");
    assert.match(body.incidentId, /^[0-9a-f-]{36}$/);
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0]?.phase, scenario.startsWith("identity") ? "IDENTITY_LINK" : "MEMBERSHIP_GRANT");
    assert.equal(grants, scenario.startsWith("identity") ? 0 : 1);
    assert.equal(deletes, 0);
    assert.doesNotMatch(JSON.stringify(body), /private@example|private-existing|private-provider|Private Person|000000000111/);
    assert.doesNotMatch(JSON.stringify(logs), /private@example|private-existing|private-provider|Private Person|000000000111/);
  });
}

test("an existing account the provider does not know is a 404 and nothing is granted", async (t) => {
  mockProviders(t, { admin: () => ({}), clerk: () => ({ getUserList: async () => ({ data: [] }) }) });
  const { response, calls } = run("membership.add_existing", existingAccount, () => ({ data: { id: "m" }, error: null }));
  assert.equal((await response).status, 404);
  assert.deepEqual(calls.map((call) => call.fn), ["authz_has"]);
});
