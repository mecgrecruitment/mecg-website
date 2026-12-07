import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const VISITOR = "8b0e3f5a-6c1d-4f7e-9a2b-1c3d5e7f9a0b";
const SESSION = "1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d";
const PAGE = "9f8e7d6c-5b4a-4321-8fed-cba987654321";

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://mecg.example/api/insights/collect", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": CHROME, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function mock(t: test.TestContext, options: { limit?: "allowed" | "limited" | "unavailable"; calls?: Array<Record<string, unknown>> } = {}) {
  t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimitStatus: async () => options.limit ?? "allowed", clientIp: () => "203.0.113.7" } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({}) } });
  t.mock.module("@/lib/screening-rpc", { namedExports: { screeningRpc: async (_client: unknown, name: string, args: Record<string, unknown>) => { options.calls?.push({ name, ...args }); return { data: 1, error: null }; } } });
}

async function route(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

test("a pageview is stored with device, geo and a cleaned path, never the IP", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { calls });
  const { POST } = await route("valid");
  const response = await POST(request({
    visitorId: VISITOR,
    sessionId: SESSION,
    events: [{ kind: "pageview", path: "/admin/applications/3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b?tab=x", pageId: PAGE, referrer: "https://www.instagram.com/p/abc", source: "Diag-Flyer", viewportW: 390 }],
  }, { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "MI", "x-vercel-ip-city": "Ann%20Arbor" }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 1);
  const [row] = calls[0]!.p_events as Array<Record<string, unknown>>;
  assert.equal(row!.path, "/admin/applications/:id");
  assert.equal(row!.referrer_host, "instagram.com");
  assert.equal(row!.source, "diag-flyer");
  assert.deepEqual([row!.device, row!.browser, row!.os], ["mobile", "Safari", "iOS"]);
  assert.deepEqual([row!.country, row!.region, row!.city], ["US", "MI", "Ann Arbor"]);
  assert.ok(!JSON.stringify(calls).includes("203.0.113.7"));
});

test("bots are ignored and malformed batches are rejected before the database", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { calls });
  const { POST } = await route("invalid");
  assert.equal((await POST(request({}, { "user-agent": "Googlebot/2.1" }))).status, 204);
  for (const body of [
    {},
    "not json",
    { visitorId: "nope", sessionId: SESSION, events: [{ kind: "pageview", path: "/", pageId: PAGE }] },
    { visitorId: VISITOR, sessionId: SESSION, events: [] },
    { visitorId: VISITOR, sessionId: SESSION, events: [{ kind: "drop-table", path: "/", pageId: PAGE }] },
    { visitorId: VISITOR, sessionId: SESSION, events: [{ kind: "vital", path: "/", pageId: PAGE }] },
    { visitorId: VISITOR, sessionId: SESSION, events: Array.from({ length: 41 }, () => ({ kind: "pageview", path: "/", pageId: PAGE })) },
  ]) {
    assert.equal((await POST(request(body))).status, 400, JSON.stringify(body).slice(0, 80));
  }
  assert.equal(calls.length, 0);
});

test("the rate limit stops a batch from being stored", async (t) => {
  const calls: Array<Record<string, unknown>> = [];
  mock(t, { limit: "limited", calls });
  const { POST } = await route("limited");
  const response = await POST(request({ visitorId: VISITOR, sessionId: SESSION, events: [{ kind: "pageview", path: "/", pageId: PAGE }] }));
  assert.equal(response.status, 429);
  assert.equal(calls.length, 0);
});
