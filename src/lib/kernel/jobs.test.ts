import assert from "node:assert/strict";
import test from "node:test";
import { drainJobs, jobHandlers, retryDelaySeconds, type ClaimedJob, type JobQueueClient } from "./jobs.ts";

function job(id: string, kind: string, attempts = 1): ClaimedJob {
  return { id, kind, payload: { n: 1 }, attempts, max_attempts: 3, lease_token: `token-${id}` };
}

function fakeClient(claimed: ClaimedJob[], failStatus = "QUEUED") {
  const log: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      log.push({ fn, args });
      if (fn === "job_claim") return Promise.resolve({ data: claimed, error: null });
      if (fn === "job_complete") return Promise.resolve({ data: true, error: null });
      return Promise.resolve({ data: failStatus, error: null });
    },
  } as unknown as JobQueueClient;
  return { client, log };
}

test("the default handler map includes echo", () => {
  assert.deepEqual(Object.keys(jobHandlers), ["echo"]);
});

test("an empty handler map claims nothing", async () => {
  const { client, log } = fakeClient([]);
  assert.deepEqual(await drainJobs(client, {}), { claimed: 0, done: 0, retried: 0, dead: 0, lost: 0 });
  assert.equal(log.length, 0);
});

test("claims only kinds with handlers and completes successes with their lease token", async () => {
  const { client, log } = fakeClient([job("a", "echo")]);
  const seen: unknown[] = [];
  const summary = await drainJobs(client, { echo: async (payload) => void seen.push(payload) }, { limit: 500, leaseSeconds: 30 });
  assert.deepEqual(summary, { claimed: 1, done: 1, retried: 0, dead: 0, lost: 0 });
  assert.deepEqual(seen, [{ n: 1 }]);
  assert.deepEqual(log[0], { fn: "job_claim", args: { p_kind_filter: ["echo"], p_limit: 50, p_lease_seconds: 30 } });
  assert.deepEqual(log[1], { fn: "job_complete", args: { p_job_id: "a", p_lease_token: "token-a" } });
});

test("a throwing handler fails the job with backoff and counts DEAD results", async () => {
  const { client, log } = fakeClient([job("a", "echo", 3)], "DEAD");
  const summary = await drainJobs(client, { echo: async () => { throw new Error("smtp down"); } });
  assert.deepEqual(summary, { claimed: 1, done: 0, retried: 0, dead: 1, lost: 0 });
  const fail = log.find((entry) => entry.fn === "job_fail")!;
  assert.match(String(fail.args.p_error), /smtp down/);
  assert.equal(fail.args.p_retry_after, "120 seconds");
  assert.equal(fail.args.p_lease_token, "token-a");
});

test("one failing job does not stop the rest of the batch", async () => {
  const { client } = fakeClient([job("a", "echo"), job("b", "echo")]);
  let calls = 0;
  const summary = await drainJobs(client, { echo: async () => { if (calls++ === 0) throw new Error("boom"); } });
  assert.deepEqual(summary, { claimed: 2, done: 1, retried: 1, dead: 0, lost: 0 });
});

test("a claim error is reported, not thrown", async () => {
  const client = { rpc: () => Promise.resolve({ data: null, error: { message: "db down" } }) } as unknown as JobQueueClient;
  assert.deepEqual(await drainJobs(client, jobHandlers), { error: "db down" });
});

test("retry delay doubles per attempt and caps at an hour", () => {
  assert.deepEqual([1, 2, 3, 20].map(retryDelaySeconds), [30, 60, 120, 3600]);
});
