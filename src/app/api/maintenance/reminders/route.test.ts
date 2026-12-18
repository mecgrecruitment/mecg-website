import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const SECRET = "r".repeat(40);

function request(headers: Record<string, string> = { authorization: `Bearer ${SECRET}` }) {
  return new NextRequest("http://localhost/api/maintenance/reminders", { headers });
}

// null unsets the variable; assigning undefined would store the string "undefined".
function withCronSecret<T>(fn: () => T, value: string | null = SECRET): T {
  const previous = process.env.CRON_SECRET;
  if (value === null) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
}

async function importRoute(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

const drained: string[][] = [];

function mockQueue(t: test.TestContext, result: { data: unknown; error: unknown }) {
  const calls: string[] = [];
  t.mock.module("@/lib/supabase/admin", {
    namedExports: { createAdminClient: () => ({ rpc: async (name: string) => { calls.push(name); return result; } }) },
  });
  t.mock.module("@/lib/kernel/drain-soon", { namedExports: { drainSoon: (kinds: string[]) => { drained.push(kinds); } } });
  return calls;
}

function mockNoWork(t: test.TestContext) {
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("should not run"); } } });
  t.mock.module("@/lib/kernel/drain-soon", { namedExports: { drainSoon: () => { throw new Error("should not run"); } } });
}

test("the cron queues reminders in the database and sends none itself", async (t) => {
  const calls = mockQueue(t, { data: 2, error: null });
  const { GET } = await withCronSecret(() => importRoute("queues"));
  const response = await withCronSecret(() => GET(request()));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { queued: 2 });
  assert.deepEqual(calls, ["enqueue_reminders"]);
  assert.deepEqual(drained.at(-1), ["mail.reminder"]);
});

test("a run with nothing owed starts no drain", async (t) => {
  drained.length = 0;
  mockQueue(t, { data: 0, error: null });
  const { GET } = await withCronSecret(() => importRoute("nothing-owed"));
  const response = await withCronSecret(() => GET(request()));

  assert.deepEqual(await response.json(), { queued: 0 });
  assert.deepEqual(drained, []);
});

test("a queueing failure is a 500 with no database detail", async (t) => {
  mockQueue(t, { data: null, error: { code: "57014", message: "internal detail" } });
  t.mock.method(console, "error", () => undefined);
  const { GET } = await withCronSecret(() => importRoute("queue-failure"));
  const response = await withCronSecret(() => GET(request()));

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Could not queue reminders" });
});

test("reminders reject a missing authorization header", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("missing-header"));
  const response = await withCronSecret(() => GET(request({})));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});

test("reminders reject a wrong secret", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("wrong-secret"));
  const response = await withCronSecret(() => GET(request({ authorization: "Bearer nope" })));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});

test("reminders refuse to run when CRON_SECRET is unset", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("unset-secret"));
  const response = await withCronSecret(() => GET(request()), null);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Not configured" });
});

test("reminders refuse to run when CRON_SECRET is blank", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("blank-secret"));
  const response = await withCronSecret(() => GET(request({ authorization: "Bearer  " })), "  ");

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Not configured" });
});
