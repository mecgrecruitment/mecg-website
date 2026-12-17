import test from "node:test";
import assert from "node:assert/strict";
const id = "00000000-0000-4000-8000-00000000000a";
async function route(name: string): Promise<typeof import("./route")> { return import(`./route.ts?${name}`); }
function request(payload: unknown) { return new Request("https://example.com/api/member/placements/remove", { method: "POST", body: JSON.stringify(payload) }); }

test("remove checks sign-in and shape, then lets the database decide", async (t) => {
  let user: unknown = null;
  const calls: unknown[] = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => user } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc: async (name: string, args: unknown) => { calls.push([name, args]); return { data: true, error: null }; } }) } });
  const { POST } = await route("remove");
  assert.equal((await POST(request({ id }))).status, 401);
  // A signed-in alum with no active membership can still remove their own entry.
  user = { id: "u", active: true, memberships: [] };
  for (const bad of [{ id: null }, { id: "x" }, { id, extra: 1 }, [id]]) assert.equal((await POST(request(bad))).status, 400, JSON.stringify(bad));
  assert.equal((await POST(request({ id }))).status, 200);
  assert.deepEqual(calls, [["remove_placement", { target_id: id }]]);
});
