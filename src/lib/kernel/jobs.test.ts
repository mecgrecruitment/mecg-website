import assert from "node:assert/strict";
import test from "node:test";
import { drainJobs, jobHandlers, JobError, retryDelaySeconds, type ClaimedJob, type JobQueueClient } from "./jobs.ts";

function job(id: string, kind: string, attempts = 1): ClaimedJob {
  return { id, kind, payload: { n: 1 }, attempts, max_attempts: 3, lease_token: `token-${id}` };
}

function fakeClient(claimed: ClaimedJob[], failStatus = "QUEUED") {
  const log: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      log.push({ fn, args });
      if (fn === "job_claim") return Promise.resolve({ data: claimed, error: null });
      if (fn === "job_complete" || fn === "job_dead") return Promise.resolve({ data: true, error: null });
      return Promise.resolve({ data: failStatus, error: null });
    },
  } as unknown as JobQueueClient;
  return { client, log };
}

test("the default handler map includes mail and document cleanup", () => {
  assert.deepEqual(Object.keys(jobHandlers).sort(), [
    "echo", "mail.application_receipt", "mail.board_message", "mail.checkin_thanks", "mail.contact", "mail.decision",
    "mail.evaluation_assigned", "mail.event_cancelled", "mail.reminder", "mail.speed_dating_invitation",
    "storage.headshot_cleanup", "storage.resume_cleanup",
  ]);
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

test("a permanent failure goes straight to DEAD without a retry", async () => {
  const { client, log } = fakeClient([job("a", "echo")]);
  const summary = await drainJobs(client, { echo: async () => { throw new JobError("HTTP_422", { permanent: true }); } });
  assert.deepEqual(summary, { claimed: 1, done: 0, retried: 0, dead: 1, lost: 0 });
  const dead = log.find((entry) => entry.fn === "job_dead")!;
  assert.match(String(dead.args.p_error), /^HTTP_422: /);
  assert.equal(dead.args.p_lease_token, "token-a");
  assert.equal(log.some((entry) => entry.fn === "job_fail"), false);
});

test("a transient JobError is retried and keeps its category first", async () => {
  const { client, log } = fakeClient([job("a", "echo", 2)]);
  await drainJobs(client, { echo: async () => { throw new JobError("HTTP_503"); } });
  const fail = log.find((entry) => entry.fn === "job_fail")!;
  assert.match(String(fail.args.p_error), /^HTTP_503: /);
  assert.equal(fail.args.p_retry_after, "60 seconds");
});

test("drains in bounded batches until the queue is empty", async () => {
  const batches = [[job("a", "echo"), job("b", "echo")], [job("c", "echo"), job("d", "echo")], [job("e", "echo")]];
  const log: string[] = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      log.push(fn);
      if (fn === "job_claim") {
        assert.equal(args.p_limit, 2);
        return Promise.resolve({ data: batches.shift() ?? [], error: null });
      }
      return Promise.resolve({ data: fn === "job_complete" ? true : null, error: null });
    },
  } as unknown as JobQueueClient;
  const summary = await drainJobs(client, { echo: async () => undefined }, { limit: 2 });
  assert.deepEqual(summary, { claimed: 5, done: 5, retried: 0, dead: 0, lost: 0 });
  assert.equal(log.filter((fn) => fn === "job_claim").length, 3);
});

test("stops claiming new batches once the time budget is spent", async () => {
  let clock = 0;
  let claims = 0;
  const client = {
    rpc(fn: string) {
      if (fn === "job_claim") {
        claims += 1;
        return Promise.resolve({ data: [job(`j${claims}a`, "echo"), job(`j${claims}b`, "echo")], error: null });
      }
      return Promise.resolve({ data: fn === "job_complete" ? true : null, error: null });
    },
  } as unknown as JobQueueClient;
  // Every handler call advances the fake clock 10 s; the budget is 25 s.
  const summary = await drainJobs(client, { echo: async () => { clock += 10_000; } }, { limit: 2, budgetMs: 25_000, now: () => clock });
  assert.ok(!("error" in summary));
  assert.equal(claims, 2, "a third batch must not start after 40 s of a 25 s budget");
  assert.equal(summary.claimed, 4);
  assert.equal(summary.done, 4, "every claimed job is finished, none left holding a lease");
});

test("the drain records its run, including a claim error", async () => {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      return Promise.resolve(fn === "job_claim" ? { data: null, error: { message: "db down" } } : { data: null, error: null });
    },
  } as unknown as JobQueueClient;
  assert.deepEqual(await drainJobs(client, jobHandlers), { error: "db down" });
  const record = calls.find((call) => call.fn === "job_drain_record")!;
  assert.equal(record.args.p_error, "db down");
  assert.equal(record.args.p_claimed, 0);
});

test("record: false skips the heartbeat", async () => {
  const { client, log } = fakeClient([]);
  await drainJobs(client, jobHandlers, { record: false });
  assert.equal(log.some((entry) => entry.fn === "job_drain_record"), false);
});

test("a claim error is reported, not thrown", async () => {
  const client = { rpc: () => Promise.resolve({ data: null, error: { message: "db down" } }) } as unknown as JobQueueClient;
  assert.deepEqual(await drainJobs(client, jobHandlers), { error: "db down" });
});

test("retry delay doubles per attempt and caps at an hour", () => {
  assert.deepEqual([1, 2, 3, 20].map(retryDelaySeconds), [30, 60, 120, 3600]);
});
