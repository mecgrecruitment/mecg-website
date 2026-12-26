import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const request = () => new NextRequest("http://localhost/api/coffee-chats", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "Synthetic Student", email: "U00012@example.invalid" }),
});

function mock(t: test.TestContext, limited: boolean, calls: string[]) {
  t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimit: async () => !limited, clientIp: () => "203.0.113.7" } });
  // Anonymous and signed-in callers cannot execute request_coffee_chat, so only this client works.
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({ rpc: async (name: string) => { calls.push(name); return { data: "id", error: null }; } }) } });
}

async function route(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

test("a coffee chat request is saved with the service-role client", async (t) => {
  const calls: string[] = [];
  mock(t, false, calls);
  assert.equal((await (await route("saved")).POST(request())).status, 200);
  assert.deepEqual(calls, ["request_coffee_chat"]);
});

test("a rate-limited request never reaches the database", async (t) => {
  const calls: string[] = [];
  mock(t, true, calls);
  assert.equal((await (await route("limited")).POST(request())).status, 429);
  assert.equal(calls.length, 0);
});
