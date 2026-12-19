import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

function user(role: "BOARD" | "MEMBER") {
  return {
    id: "u1", email: "board@umich.edu", name: "Board", active: true,
    memberships: [{ id: "m1", cycleId: "cycle-1", role, active: true, cycle: { id: "cycle-1", name: "Cycle", status: "IN_PROCESS", createdAt: new Date() } }],
  };
}

const BODY = { cycleId: "cycle-1", statuses: ["SUBMITTED"], subject: "Next steps", body: "See you soon." };

function request(body: unknown = BODY, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/admin/messages", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
  });
}

const drained: string[][] = [];
function mock(t: test.TestContext, role: "BOARD" | "MEMBER", rpc: (name: string, args: Record<string, unknown>) => { data: unknown; error: unknown }) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => user(role) } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => ({ rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return rpc(name, args); } }) },
  });
  t.mock.module("@/lib/kernel/drain-soon", { namedExports: { drainSoon: (kinds: string[]) => { drained.push(kinds); } } });
  return calls;
}

async function importRoute(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

test("a bulk message is queued by one command, with the client's key, and nothing is sent inline", async (t) => {
  const key = "7f9b2f0e-5c1d-4b7a-9c53-0e5f0c1a2b3d";
  const calls = mock(t, "BOARD", () => ({ data: { queued: 3 }, error: null }));
  const { POST } = await importRoute("queued");
  const response = await POST(request(BODY, { "idempotency-key": key }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { queued: 3 });
  assert.deepEqual(calls, [{ name: "cmd_send_board_message", args: { p_command_id: key, p_cycle_id: "cycle-1", p_statuses: ["SUBMITTED"], p_subject: "Next steps", p_body: "See you soon." } }]);
  assert.deepEqual(drained.at(-1), ["mail.board_message"]);
});

test("without the RECRUITMENT_OPERATIONS capability nothing is queued", async (t) => {
  const calls = mock(t, "MEMBER", () => ({ data: null, error: null }));
  const { POST } = await importRoute("forbidden");
  assert.equal((await POST(request())).status, 403);
  assert.deepEqual(calls, []);
});

test("an over-large selection surfaces the database rule, not a 500", async (t) => {
  mock(t, "BOARD", () => ({ data: null, error: { code: "P0001", message: "More than 300 recipients matched. Narrow the selection." } }));
  const { POST } = await importRoute("too-many");
  const response = await POST(request());
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /More than 300/);
});

test("the database throttle is a 429 with its own message", async (t) => {
  mock(t, "BOARD", () => ({ data: null, error: { code: "P0001", hint: "RATE_LIMITED", message: "You have sent several bulk messages recently. Wait a while and try again." } }));
  const { POST } = await importRoute("throttled");
  const response = await POST(request());
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /several bulk messages/);
});

test("a malformed Idempotency-Key is rejected before the database", async (t) => {
  const calls = mock(t, "BOARD", () => ({ data: { queued: 1 }, error: null }));
  const { POST } = await importRoute("bad-key");
  assert.equal((await POST(request(BODY, { "idempotency-key": "nope" }))).status, 400);
  assert.deepEqual(calls, []);
});

test("an unexpected database failure is a generic 500", async (t) => {
  mock(t, "BOARD", () => ({ data: null, error: { code: "XX000", message: "private detail" } }));
  t.mock.method(console, "error", () => undefined);
  const { POST } = await importRoute("db-failure");
  const response = await POST(request());
  assert.equal(response.status, 500);
  assert.doesNotMatch(JSON.stringify(await response.json()), /private detail/);
});
