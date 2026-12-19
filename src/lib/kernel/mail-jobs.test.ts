import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { drainJobs, type ClaimedJob, type JobQueueClient } from "./jobs.ts";
import { mailHandlers, mailIdempotencyKey } from "./mail-jobs.ts";

// Resend is never reached: global fetch is replaced for every test in this file.
const realFetch = globalThis.fetch;
const realEnv = { key: process.env.RESEND_API_KEY, from: process.env.RESEND_FROM_EMAIL };
type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
let calls: Call[] = [];
let responder: () => Response | Promise<Response>;

beforeEach(() => {
  calls = [];
  process.env.RESEND_API_KEY = "re_test_synthetic";
  process.env.RESEND_FROM_EMAIL = "Recruitment <recruitment@example.invalid>";
  responder = () => Response.json({ id: "provider-1" });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) });
    return responder();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realEnv.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = realEnv.key;
  if (realEnv.from === undefined) delete process.env.RESEND_FROM_EMAIL; else process.env.RESEND_FROM_EMAIL = realEnv.from;
});

function job(kind: string, payload: Record<string, unknown>, extra: Partial<ClaimedJob> = {}): ClaimedJob {
  return { id: "11111111-1111-4111-8111-111111111111", kind, payload, attempts: 1, max_attempts: 8, lease_token: "lease", idempotency_key: null, ...extra };
}

// A queue client whose job_claim hands out `jobs` once and which records every rpc.
function queue(jobs: ClaimedJob[], context: Record<string, unknown> = {}, failingRpc?: string) {
  const rpcs: Array<{ fn: string; args: Record<string, unknown> }> = [];
  let claimed = false;
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      rpcs.push({ fn, args });
      if (fn === failingRpc) return Promise.resolve({ data: null, error: { message: "Synthetic write failure" } });
      if (fn === "job_claim") {
        const out = claimed ? [] : jobs;
        claimed = true;
        return Promise.resolve({ data: out, error: null });
      }
      if (fn === "job_complete" || fn === "job_dead") return Promise.resolve({ data: true, error: null });
      if (fn === "job_fail") return Promise.resolve({ data: "QUEUED", error: null });
      if (fn in context) return Promise.resolve({ data: context[fn], error: null });
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as JobQueueClient;
  return { client, rpcs };
}

const receiptContext = {
  id: "n1", recipient: "applicant@example.invalid", templateKey: "APPLICATION_RECEIVED", templateVersion: 1,
  attemptCount: 1, idempotencyKey: "application-received:a1", applicantName: "Ada",
};

test("a receipt job sends once, keyed by the ledger key, and completes", async () => {
  const { client, rpcs } = queue(
    [job("mail.application_receipt", { notification_id: "n1" }, { idempotency_key: "application-received:a1" })],
    { notification_mail_context: receiptContext },
  );
  const summary = await drainJobs(client, mailHandlers);
  assert.deepEqual(summary, { claimed: 1, done: 1, retried: 0, dead: 0, lost: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://api.resend.com/emails");
  assert.equal(calls[0]!.headers["Idempotency-Key"], "application-received:a1");
  assert.deepEqual(calls[0]!.body.to, ["applicant@example.invalid"]);
  assert.equal(calls[0]!.body.subject, "We received your MECG application");
  assert.deepEqual(rpcs.find((r) => r.fn === "notification_record_sent")?.args, { p_notification_id: "n1", p_provider_id: "provider-1" });
});

test("provider acceptance followed by a receipt write error queues a retry", async () => {
  const { client, rpcs } = queue(
    [job("mail.application_receipt", { notification_id: "n1" }, { idempotency_key: "application-received:a1" })],
    { notification_mail_context: receiptContext },
    "notification_record_sent",
  );
  assert.deepEqual(await drainJobs(client, mailHandlers), { claimed: 1, done: 0, retried: 1, dead: 0, lost: 0 });
  assert.equal(calls[0]!.headers["Idempotency-Key"], "application-received:a1");
  assert.match(String(rpcs.find((call) => call.fn === "job_fail")?.args.p_error), /^RECEIPT_RECORD_FAILED:/);
  assert.ok(!rpcs.some((call) => call.fn === "job_complete"));
});

test("a job without its own key uses the job id as the Resend Idempotency-Key", async () => {
  const { client } = queue([job("mail.contact", { name: "Sam", email: "sam@example.invalid", subject: "Hi", message: "Hello" })]);
  await drainJobs(client, mailHandlers);
  assert.equal(calls[0]!.headers["Idempotency-Key"], "11111111-1111-4111-8111-111111111111");
  assert.equal(calls[0]!.body.reply_to, "sam@example.invalid");
  assert.match(String(calls[0]!.body.subject), /^MECG website: Hi$/);
  assert.equal(mailIdempotencyKey({ id: "x", idempotency_key: null }), "x");
  assert.equal(mailIdempotencyKey({ id: "x", idempotency_key: "k" }), "k");
});

test("a transient Resend failure (503) fails the job for retry and records the category", async () => {
  responder = () => new Response("unavailable", { status: 503 });
  const { client, rpcs } = queue([job("mail.contact", { name: "Sam", email: "sam@example.invalid", subject: "Hi", message: "Hello" })]);
  const summary = await drainJobs(client, mailHandlers);
  assert.deepEqual(summary, { claimed: 1, done: 0, retried: 1, dead: 0, lost: 0 });
  const fail = rpcs.find((r) => r.fn === "job_fail")!;
  assert.match(String(fail.args.p_error), /^HTTP_503: /);
  assert.equal(rpcs.some((r) => r.fn === "job_dead"), false);
});

test("a rate limit (429) and a network error are retried", async () => {
  responder = () => new Response("slow down", { status: 429 });
  let { client, rpcs } = queue([job("mail.contact", { name: "S", email: "s@example.invalid", subject: "Hi", message: "m" })]);
  await drainJobs(client, mailHandlers);
  assert.ok(rpcs.some((r) => r.fn === "job_fail"));
  responder = () => { throw new TypeError("fetch failed"); };
  ({ client, rpcs } = queue([job("mail.contact", { name: "S", email: "s@example.invalid", subject: "Hi", message: "m" })]));
  await drainJobs(client, mailHandlers);
  assert.match(String(rpcs.find((r) => r.fn === "job_fail")!.args.p_error), /^NETWORK: /);
});

test("a permanent Resend failure (422) goes straight to DEAD", async () => {
  responder = () => new Response("invalid address", { status: 422 });
  const { client, rpcs } = queue([job("mail.contact", { name: "Sam", email: "sam@example.invalid", subject: "Hi", message: "Hello" })]);
  const summary = await drainJobs(client, mailHandlers);
  assert.deepEqual(summary, { claimed: 1, done: 0, retried: 0, dead: 1, lost: 0 });
  const dead = rpcs.find((r) => r.fn === "job_dead")!;
  assert.match(String(dead.args.p_error), /^HTTP_422: /);
  assert.doesNotMatch(String(dead.args.p_error), /invalid address/, "provider response bodies are never stored");
});

test("a provider that is not configured is retried, not killed", async () => {
  delete process.env.RESEND_API_KEY;
  const { client, rpcs } = queue([job("mail.contact", { name: "Sam", email: "sam@example.invalid", subject: "Hi", message: "Hello" })]);
  await drainJobs(client, mailHandlers);
  assert.equal(calls.length, 0);
  assert.match(String(rpcs.find((r) => r.fn === "job_fail")!.args.p_error), /^NOT_CONFIGURED: /);
});

test("a ledger row that was already sent is skipped without a send", async () => {
  const { client } = queue([job("mail.decision", { notification_id: "n1" })], { notification_mail_context: null });
  const summary = await drainJobs(client, mailHandlers);
  assert.equal(summary && "done" in summary ? summary.done : -1, 1);
  assert.equal(calls.length, 0);
});

test("a malformed payload is a permanent failure and nothing is sent", async () => {
  const { client, rpcs } = queue([job("mail.board_message", { application_id: "a1" })]);
  const summary = await drainJobs(client, mailHandlers);
  assert.deepEqual(summary, { claimed: 1, done: 0, retried: 0, dead: 1, lost: 0 });
  assert.equal(calls.length, 0);
  assert.match(String(rpcs.find((r) => r.fn === "job_dead")!.args.p_error), /^INVALID_PAYLOAD: /);
});

test("a board message greets by name, escapes the body and logs the send once", async () => {
  const { client, rpcs } = queue(
    [job("mail.board_message", { application_id: "a1", subject: "Next steps", body: "Line <one>\n\nSecond paragraph" }, { idempotency_key: "board-message:c1:a1" })],
    { message_mail_context: { name: "Ada <Lovelace>", contact: "ada@example.invalid", cycleId: "c" } },
  );
  await drainJobs(client, mailHandlers);
  assert.equal(calls[0]!.headers["Idempotency-Key"], "board-message:c1:a1");
  assert.match(String(calls[0]!.body.html), /Hi Ada &lt;Lovelace&gt;/);
  assert.match(String(calls[0]!.body.html), /Line &lt;one&gt;/);
  const record = rpcs.find((r) => r.fn === "message_record_sent")!;
  assert.equal(record.args.p_job_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(record.args.p_kind, "BULK");
});

test("a board message stays retryable if its sent record cannot be written", async () => {
  const { client, rpcs } = queue(
    [job("mail.board_message", { application_id: "a1", subject: "Next steps", body: "Synthetic message" })],
    { message_mail_context: { name: "Synthetic applicant", contact: "synthetic@example.invalid" } },
    "message_record_sent",
  );
  assert.deepEqual(await drainJobs(client, mailHandlers), { claimed: 1, done: 0, retried: 1, dead: 0, lost: 0 });
  assert.ok(!rpcs.some((call) => call.fn === "job_complete"));
});

test("a reminder formats its due time in Eastern time", async () => {
  const { client } = queue([job("mail.reminder", { kind: "EVALUATION_DUE", email: "eval@example.invalid", name: "Eve", detail: "Round 1", due_at: "2026-09-10T22:00:00Z" })]);
  await drainJobs(client, mailHandlers);
  assert.match(String(calls[0]!.body.subject), /Evaluations for Round 1 close .*September 10, 2026/);
});

test("an application draft reminder links to /apply and names the cycle", async () => {
  const { client } = queue([job("mail.reminder", { kind: "APPLICATION_DRAFT", email: "sam@example.invalid", name: "Sam Rivera", detail: "Winter 2027", due_at: "2026-12-20T05:00:00Z" })]);
  await drainJobs(client, mailHandlers);
  assert.match(String(calls[0]!.body.subject), /still a draft/);
  assert.match(String(calls[0]!.body.html), /Winter 2027/);
  assert.match(String(calls[0]!.body.html), /mecgmichigan\.com\/apply/);
});
