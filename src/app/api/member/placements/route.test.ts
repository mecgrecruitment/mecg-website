import test from "node:test";
import assert from "node:assert/strict";
const member = { id: "00000000-0000-4000-8000-000000000001", active: true, memberships: [{ cycleId: "test", role: "MEMBER", active: true }] };
async function route(name: string): Promise<typeof import("./route")> { return import(`./route.ts?${name}`); }
const placement = { kind: "INTERNSHIP", year: 2026, employer: "Ford", role: "", cityKey: "dearborn-mi", personName: "" };
const id = "00000000-0000-4000-8000-00000000000a";
function request(payload: unknown) { return new Request("https://example.com/api/member/placements", { method: "POST", body: JSON.stringify(payload) }); }
function unreachable() { return { namedExports: { createClient: async () => { throw new Error("Persistence must not be reached"); } } }; }

test("signed-out and panel-only callers cannot reach persistence", async (t) => {
  let user: unknown = null;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => user } });
  t.mock.module("@/lib/supabase/server", unreachable());
  const { POST } = await route("access");
  assert.equal((await POST(request({ id: null, revision: 0, placement }))).status, 401);
  user = { ...member, memberships: [{ cycleId: "test", role: "PANEL", active: true }] };
  assert.equal((await POST(request({ id: null, revision: 0, placement }))).status, 403);
});

test("invalid payloads are refused before the database", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => member } });
  t.mock.module("@/lib/supabase/server", unreachable());
  const { POST } = await route("invalid");
  for (const payload of [
    { id: null, revision: 1, placement }, { id, revision: 0, placement }, { id: "x", revision: 1, placement },
    { id: null, revision: -1, placement }, { id: null, revision: 0 }, { id: null, revision: 0, placement, extra: 1 },
    { id: null, revision: 0, placement: { ...placement, cityKey: "atlantis" } },
    { id: null, revision: 0, placement: { ...placement, employer: "" } }, [placement],
  ]) assert.equal((await POST(request(payload))).status, 400, JSON.stringify(payload));
});

test("a save calls the RPC with the trimmed form, and errors keep their meaning", async (t) => {
  const calls: Record<string, unknown>[] = [];
  let error: unknown = null;
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => member } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, ...args }); return { data: {}, error }; } }) } });
  const { POST } = await route("save");
  assert.equal((await POST(request({ id: null, revision: 0, placement: { ...placement, employer: " Ford " } }))).status, 200);
  assert.equal((await POST(request({ id, revision: 3, placement }))).status, 200);
  assert.deepEqual(calls, [
    { name: "save_placement", target_id: null, expected_revision: 0, payload: placement },
    { name: "save_placement", target_id: id, expected_revision: 3, payload: placement },
  ]);
  error = { code: "55000", message: "This entry changed since you opened it. Reload before saving." };
  const stale = await POST(request({ id, revision: 3, placement }));
  assert.equal(stale.status, 409);
  assert.match((await stale.json()).error, /Reload/);
  error = { code: "42501", message: "Only the board can add someone else" };
  assert.equal((await POST(request({ id: null, revision: 0, placement: { ...placement, personName: "X" } }))).status, 403);
});
