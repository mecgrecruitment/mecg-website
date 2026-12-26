import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

test("POST /api/interest refuses a string that is not an email address", async (t) => {
  const calls: unknown[] = [];
  t.mock.module("@/lib/supabase/public", { namedExports: { createPublicClient: () => ({ rpc: async (...args: unknown[]) => { calls.push(args); return { error: null }; } }) } });
  t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimit: async () => true, clientIp: () => "203.0.113.7" } });
  const { POST } = await import("./route.ts");
  const post = (email: string) => POST(new NextRequest("http://localhost/api/interest", { method: "POST", body: JSON.stringify({ name: "Ada", email }) }));
  assert.equal((await post("abc")).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await post("ada@umich.edu")).status, 200);
  assert.equal(calls.length, 1);
});
