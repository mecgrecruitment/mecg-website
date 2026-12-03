import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

function request(body: unknown) {
  return new NextRequest("http://localhost/api/links/visit", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
}

function mock(t: test.TestContext, options: { limit?: "allowed" | "limited" | "unavailable"; rpcError?: boolean; calls?: Array<Record<string, unknown>> } = {}) {
  t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimitStatus: async () => options.limit ?? "allowed", clientIp: () => "203.0.113.7" } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({}) } });
  t.mock.module("@/lib/screening-rpc", { namedExports: { screeningRpc: async (_client: unknown, name: string, args: Record<string, unknown>) => { options.calls?.push({ name, ...args }); return options.rpcError ? { data: null, error: { message: "down" } } : { data: null, error: null }; } } });
}

async function route(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

test("a valid tag is counted once, normalized", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { calls });
  const { POST } = await route("valid");
  const response = await POST(request({ source: "Diag-Flyer" }));
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [{ name: "record_link_visit", link_source: "diag-flyer" }]);
});

test("anything that isn't a tag is rejected before the database", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { calls });
  const { POST } = await route("invalid");
  for (const body of [{ source: "has space" }, {}, [], "not json", { source: "x".repeat(60) }]) {
    assert.equal((await POST(request(body))).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("the rate limit and outages never count a visit", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { limit: "limited", calls });
  const limited = await route("limited");
  assert.equal((await limited.POST(request({ source: "ig" }))).status, 429);
  assert.equal(calls.length, 0);
});

test("a limiter outage answers 503", async (t) => {
  mock(t, { limit: "unavailable" });
  const { POST } = await route("unavailable");
  assert.equal((await POST(request({ source: "ig" }))).status, 503);
});

test("a database error answers 503", async (t) => {
  mock(t, { rpcError: true });
  const { POST } = await route("rpc-error");
  assert.equal((await POST(request({ source: "ig" }))).status, 503);
});
