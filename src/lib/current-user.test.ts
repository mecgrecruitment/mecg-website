import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

type Result = { data: unknown; error: { code?: string; message?: string } | null };

const CONTEXT = {
  id: "member-uuid",
  profile: { name: "Morgan Member", email: "morgan@example.invalid", active: true },
  memberships: [{
    id: "membership-1", cycleId: "cycle-1", role: "MEMBER", active: true,
    cycle: { id: "cycle-1", name: "Fall", status: "OPEN", hash_stage: null, createdAt: "2026-09-01T12:00:00+00:00" },
  }],
};
const EXPECTED = {
  id: "member-uuid", email: "morgan@example.invalid", name: "Morgan Member", active: true,
  memberships: [{ ...CONTEXT.memberships[0], cycle: { ...CONTEXT.memberships[0]!.cycle, createdAt: new Date("2026-09-01T12:00:00Z") } }],
};

async function load(t: TestContext, key: string, context: Result, options: { session?: boolean; profileActive?: boolean } = {}) {
  const calls: string[] = [];
  t.mock.module("next/navigation", { namedExports: { redirect: () => { throw new Error("REDIRECT"); } } });
  t.mock.module("@/lib/identity/clerk-server", { namedExports: {
    verifiedSession: async () => options.session === false ? null : { issuer: "https://clerk.mecg.test", subject: "user_1" },
    resolveCurrentIdentity: async () => { calls.push("resolve"); return { appUserId: "member-uuid", issuer: "https://clerk.mecg.test", subject: "user_1" }; },
  } });
  const rows: Record<string, unknown> = {
    profiles: { id: "member-uuid", display_name: "Morgan Member", primary_email: "morgan@example.invalid", active: options.profileActive ?? true },
    memberships: [{ id: "membership-1", cycle_id: "cycle-1", role: "MEMBER", active: true,
      rush_cycles: { id: "cycle-1", name: "Fall", status: "OPEN", hash_stage: null, created_at: "2026-09-01T12:00:00+00:00" } }],
  };
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string) => { calls.push(name); return context; },
    from: (table: string) => {
      calls.push(table);
      const result = Promise.resolve({ data: rows[table], error: null });
      const query = { select: () => query, eq: () => query, maybeSingle: () => result, then: result.then.bind(result) };
      return query;
    },
  }) } });
  const { currentUser } = await import(`./auth.ts?case=${key}`) as typeof import("./auth");
  return { currentUser, calls };
}

test("a mapped user is loaded in one database call", async (t) => {
  const { currentUser, calls } = await load(t, "context", { data: CONTEXT, error: null });
  assert.deepEqual(await currentUser(), EXPECTED);
  assert.deepEqual(calls, ["current_user_context"]);
});

test("no verified session means no database call", async (t) => {
  const { currentUser, calls } = await load(t, "signed-out", { data: CONTEXT, error: null }, { session: false });
  assert.equal(await currentUser(), null);
  assert.deepEqual(calls, []);
});

for (const [key, profile] of [["inactive", { ...CONTEXT.profile, active: false }], ["hidden", null]] as const) {
  test(`an ${key} profile is not a signed-in user`, async (t) => {
    const { currentUser, calls } = await load(t, key, { data: { ...CONTEXT, profile }, error: null });
    assert.equal(await currentUser(), null);
    assert.deepEqual(calls, ["current_user_context"], "it must not retry through the older reads");
  });
}

for (const [key, result] of [
  ["first sign-in", { data: null, error: null }],
  ["deploy ahead of its migration", { data: null, error: { code: "PGRST202" } }],
] as const) {
  test(`${key} falls back to provisioning and the separate reads`, async (t) => {
    const { currentUser, calls } = await load(t, key.replaceAll(" ", "-"), result);
    assert.deepEqual(await currentUser(), EXPECTED);
    assert.deepEqual(calls, ["current_user_context", "resolve", "profiles", "memberships"]);
  });
}

test("a failed or malformed lookup throws instead of signing the user out", async (t) => {
  const failure = { code: "57014", message: "timeout" };
  const failed = await load(t, "failed", { data: null, error: failure });
  await assert.rejects(failed.currentUser(), (error) => error === failure);
  assert.deepEqual(failed.calls, ["current_user_context"]);
});

test("a malformed context is refused", async (t) => {
  const { currentUser } = await load(t, "malformed", { data: { ...CONTEXT, memberships: [{ role: "OWNER" }] }, error: null });
  await assert.rejects(currentUser(), /Invalid user context/);
});
