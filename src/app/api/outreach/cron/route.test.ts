import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const SECRET = "c".repeat(40);
const lanes = ["control", "sync", "plan", "enroll"] as const;

function request(lane: string, headers: Record<string, string> = { authorization: `Bearer ${SECRET}` }) {
  return new NextRequest(`http://localhost/api/outreach/cron/${lane}`, { headers });
}
function withEnv<T>(values: Record<string, string | null>, fn: () => Promise<T>) {
  const previous = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(values)) {
    if (v === null) delete process.env[k];
    else process.env[k] = v;
  }
  return fn().finally(() => {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}
type Call = { lane: string; deadline: number };
function mockRunner(t: test.TestContext, result: (lane: string) => unknown = () => ({ status: "ok" })) {
  const calls: Call[] = [];
  t.mock.module("@/lib/outreach/cron", {
    namedExports: {
      cronJob: async (lane: string, deadline: number) => {
        calls.push({ lane, deadline });
        return result(lane);
      },
    },
  });
  return calls;
}
async function importRoute(lane: string, tag: string) {
  return import(`./${lane}/route.ts?case=${tag}`) as Promise<typeof import("./sync/route.ts")>;
}

test("every outreach cron fails closed without CRON_SECRET and runs nothing", async (t) => {
  const calls = mockRunner(t);
  await withEnv({ CRON_SECRET: null, MECG_OUTREACH_CRON: "true" }, async () => {
    for (const lane of lanes) {
      const route = await importRoute(lane, "unset-" + lane);
      const response = await route.GET(request(lane));
      assert.equal(response.status, 503, lane);
    }
  });
  assert.equal(calls.length, 0);
});

test("a wrong or missing bearer token is refused before any work", async (t) => {
  const calls = mockRunner(t);
  await withEnv({ CRON_SECRET: SECRET, MECG_OUTREACH_CRON: "true" }, async () => {
    for (const lane of lanes) {
      const route = await importRoute(lane, "auth-" + lane);
      assert.equal((await route.GET(request(lane, {}))).status, 401, lane);
      assert.equal((await route.POST(request(lane, { authorization: "Bearer wrong" }))).status, 401, lane);
    }
  });
  assert.equal(calls.length, 0);
});

test("the cron switch keeps every lane idle until it is set", async (t) => {
  const calls = mockRunner(t);
  await withEnv({ CRON_SECRET: SECRET, MECG_OUTREACH_CRON: null }, async () => {
    const route = await importRoute("enroll", "switch");
    const response = await route.GET(request("enroll"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "disabled" });
  });
  assert.equal(calls.length, 0);
});

test("each lane runs its own job with a deadline 20 seconds before maxDuration", async (t) => {
  const calls = mockRunner(t);
  await withEnv({ CRON_SECRET: SECRET, MECG_OUTREACH_CRON: "true" }, async () => {
    for (const lane of lanes) {
      const route = await importRoute(lane, "run-" + lane);
      const before = Date.now();
      const response = await route.GET(request(lane));
      assert.equal(response.status, 200, lane);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const call = calls.at(-1)!;
      assert.equal(call.lane, lane);
      assert.equal(route.maxDuration, 300);
      assert.ok(call.deadline >= before + 280_000 && call.deadline <= Date.now() + 280_000, lane);
    }
  });
});

test("a failed or crashed run answers 503 without leaking the error", async (t) => {
  mockRunner(t, (lane) => {
    if (lane === "sync") return { status: "failed", problem: "Apollo was unreachable." };
    throw new Error("postgres://worker:secret@db/outreach refused");
  });
  const errors = t.mock.method(console, "error", () => {});
  await withEnv({ CRON_SECRET: SECRET, MECG_OUTREACH_CRON: "true" }, async () => {
    const sync = await importRoute("sync", "failed");
    assert.equal((await sync.GET(request("sync"))).status, 503);
    const control = await importRoute("control", "crash");
    const response = await control.GET(request("control"));
    assert.equal(response.status, 503);
    assert.doesNotMatch(JSON.stringify(await response.json()), /secret|postgres/);
  });
  assert.ok(errors.mock.callCount() >= 1);
});
