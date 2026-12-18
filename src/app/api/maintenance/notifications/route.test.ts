import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const SECRET = "n".repeat(40);

function request(headers: Record<string, string> = { authorization: `Bearer ${SECRET}` }) {
  return new NextRequest("http://localhost/api/maintenance/notifications", { headers });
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

// operationalLog writes one JSON line per record through console.error; keep
// only those so the loop's ad hoc console.error calls do not pollute the check.
function degradedRecords(t: test.TestContext) {
  const records: Array<Record<string, unknown>> = [];
  t.mock.method(console, "error", (value: unknown) => {
    if (typeof value !== "string" || !value.startsWith("{")) return;
    const record = JSON.parse(value);
    if (record.service === "mecg-recruitment" && record.level === "error") records.push(record);
  });
  return records;
}

function mockDrain(t: test.TestContext, result: unknown) {
  const calls: Array<{ kinds?: readonly string[] }> = [];
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({ admin: true }) } });
  t.mock.module("@/lib/kernel/jobs", {
    namedExports: {
      jobHandlers: {},
      drainJobs: async (_client: unknown, _handlers: unknown, options: { kinds?: readonly string[] }) => {
        calls.push(options);
        return result;
      },
    },
  });
  return calls;
}

test("the notification endpoint drains the mail kinds through the job queue", async (t) => {
  const calls = mockDrain(t, { claimed: 2, done: 2, retried: 0, dead: 0, lost: 0 });
  const records = degradedRecords(t);
  const { GET } = await withCronSecret(() => importRoute("drains"));
  const response = await withCronSecret(() => GET(request()));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { claimed: 2, done: 2, retried: 0, dead: 0, lost: 0 });
  assert.ok(calls[0]?.kinds?.includes("mail.decision") && calls[0].kinds.includes("mail.application_receipt"));
  assert.equal(calls[0]?.kinds?.includes("echo"), false, "only mail kinds are drained here");
  assert.equal(records.length, 0);
});

test("the notification endpoint logs a degraded run when mail is retrying or dead", async (t) => {
  mockDrain(t, { claimed: 3, done: 1, retried: 1, dead: 1, lost: 0 });
  const records = degradedRecords(t);
  const { GET } = await withCronSecret(() => importRoute("degraded"));
  const response = await withCronSecret(() => GET(request()));

  assert.equal(response.status, 200);
  assert.equal(records.length, 1);
  assert.deepEqual({ event: records[0].event, code: records[0].code }, { event: "cron.notifications_degraded", code: "DELIVERY_FAILED" });
});

test("the notification endpoint reports a claim failure", async (t) => {
  mockDrain(t, { error: "db down" });
  const records = degradedRecords(t);
  const { GET } = await withCronSecret(() => importRoute("claim-error"));
  const response = await withCronSecret(() => GET(request()));

  assert.equal(response.status, 500);
  assert.equal(records[0]?.code, "CLAIM_FAILED");
});

function mockNoWork(t: test.TestContext) {
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("should not run"); } } });
}

test("notification worker rejects a missing authorization header", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("missing-header"));
  const response = await withCronSecret(() => GET(request({})));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});

test("notification worker rejects a wrong secret", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("wrong-secret"));
  const response = await withCronSecret(() => GET(request({ authorization: "Bearer nope" })));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});

test("notification worker refuses to run when CRON_SECRET is unset", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("unset-secret"));
  const response = await withCronSecret(() => GET(request()), null);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Not configured" });
});

test("notification worker refuses to run when CRON_SECRET is blank", async (t) => {
  mockNoWork(t);
  const { GET } = await withCronSecret(() => importRoute("blank-secret"));
  const response = await withCronSecret(() => GET(request({ authorization: "Bearer  " })), "  ");

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Not configured" });
});
