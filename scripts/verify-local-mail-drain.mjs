// Run after verify-local-release-workflow.mjs in the same disposable project.
// Exact production mail handlers send only to this process's loopback sink.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { localReleaseClient, localReleaseTarget, result } from "./lib/local-release-target.mjs";

const { apiUrl, serviceKey } = localReleaseTarget(process.argv[2]);
const service = localReleaseClient(apiUrl, serviceKey);
const ledger = await result("find the synthetic rehearsal outbox", service.from("notification_outbox")
  .select("id,application_id,recipient,template_key,idempotency_key,status")
  .like("recipient", "synthetic-mecg-applicant-%@example.invalid"));
function fixture(template, kind) {
  const matches = ledger.filter((row) => row.template_key === template);
  assert.equal(matches.length, 1, "Run the local release workflow once in this disposable project");
  const [row] = matches;
  assert.equal(row.status, "PENDING");
  return { ...row, kind };
}
const receipt = fixture("APPLICATION_RECEIVED", "mail.application_receipt");
const decision = fixture("DECISION_RELEASED", "mail.decision");
const applicationId = randomUUID();
const cycleId = randomUUID();
const { pnm_id: pnmId } = await result("find the applicant on the synthetic receipt", service.from("applications")
  .select("pnm_id").eq("id", receipt.application_id).single());
const { auth_user_id: applicantId } = await result("find the synthetic applicant account", service.from("pnms")
  .select("auth_user_id").eq("id", pnmId).single());
assert.ok(applicantId);
await result("create a second cycle for the reminder", service.from("rush_cycles").insert({
  id: cycleId, name: "Synthetic reminder cycle", status: "OPEN",
  opens_at: new Date(Date.now() - 60_000).toISOString(),
  closes_at: new Date(Date.now() + 3_600_000).toISOString(),
}));
await result("create an application draft", service.from("applications").insert({
  id: applicationId, cycle_id: cycleId, pnm_id: pnmId, status: "DRAFT",
}));
const reminder = {
  kind: "mail.reminder", template_key: "REMINDER", recipient: receipt.recipient,
  idempotency_key: `reminder:APPLICATION_DRAFT:${applicationId}:${applicantId}`,
};
const scheduled = await result("read the job scheduled for the draft", service.from("job")
  .select("status,attempts,payload").eq("idempotency_key", reminder.idempotency_key).single());
assert.equal(scheduled.status, "QUEUED");
assert.equal(scheduled.attempts, 0);
assert.equal(scheduled.payload.email, undefined);
const expected = new Map([receipt, decision, reminder].map((row) => [row.idempotency_key, row]));

const calls = new Map();
const accepted = new Map();
const events = new EventEmitter();
let sinkError;
const sink = createServer(async (request, response) => {
  try {
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/emails");
    assert.equal(request.headers.authorization, "Bearer synthetic-release-key");
    const key = request.headers["idempotency-key"];
    const row = expected.get(key);
    assert.ok(row, "The worker tried to send a non-rehearsal message");
    let body = "";
    for await (const chunk of request) body += chunk;
    const email = JSON.parse(body);
    assert.deepEqual(email.to, [row.recipient]);
    if (row === reminder) assert.match(email.html, /Synthetic reminder cycle/);

    const prior = calls.get(key) ?? [];
    if (prior.length) assert.equal(body, prior[0], "Retries must keep the same message body");
    calls.set(key, [...prior, body]);
    if (key === receipt.idempotency_key && prior.length === 0) {
      response.writeHead(503).end();
      return;
    }

    if (!accepted.has(key)) accepted.set(key, `synthetic-provider-${row.template_key.toLowerCase()}`);
    if (key === decision.idempotency_key && prior.length === 0) {
      // Accept the message but hold the HTTP response so the worker can be
      // stopped before it records the acknowledgement.
      events.emit("decision-accepted");
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ id: accepted.get(key) }));
  } catch (error) {
    sinkError = error;
    response.writeHead(400).end();
  }
});
sink.listen(0, "127.0.0.1");
await once(sink, "listening");
const sinkOrigin = `http://127.0.0.1:${sink.address().port}`;
const workerFile = fileURLToPath(new URL("./lib/local-mail-worker.mjs", import.meta.url));
const loaderFile = fileURLToPath(new URL("./esm-loader.mjs", import.meta.url));
const children = new Set();

function startWorker(row, failReceipt = false) {
  const child = fork(workerFile, [], {
    execArgv: ["--import", loaderFile],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: {
      MECG_REHEARSAL_API: apiUrl.origin,
      MECG_REHEARSAL_SINK: sinkOrigin,
      MECG_REHEARSAL_SERVICE_KEY: serviceKey,
      MECG_REHEARSAL_KIND: row.kind,
      MECG_REHEARSAL_FAIL_RECEIPT: failReceipt ? "1" : "0",
    },
  });
  children.add(child);
  let summary;
  child.on("message", (message) => { summary = message; });
  const exit = once(child, "exit").then(([code, signal]) => {
    children.delete(child);
    return { code, signal, summary };
  });
  return { child, exit };
}

async function drain(row, failReceipt = false) {
  const { exit } = startWorker(row, failReceipt);
  const report = await exit;
  if (sinkError) throw sinkError;
  assert.equal(report.code, 0);
  assert.ok(report.summary && !report.summary.error, "The real job drain failed");
  return report.summary;
}

async function inspect(row) {
  const [job, notification] = await Promise.all([
    result("read the actual job", service.from("job")
      .select("id,status,attempts,run_at,lease_until,last_error")
      .eq("idempotency_key", row.idempotency_key).single()),
    result("read the actual outbox row", service.from("notification_outbox")
      .select("status,provider_message_id,attempt_count").eq("id", row.id).single()),
  ]);
  return { job, notification };
}

async function makeRetryDue(row, attempt, category) {
  const { job, notification } = await inspect(row);
  assert.equal(job.status, "QUEUED");
  assert.equal(job.attempts, attempt);
  assert.match(job.last_error, new RegExp(`^${category}:`));
  assert.ok(Date.parse(job.run_at) > Date.now(), "The retry was scheduled in the future");
  assert.equal(notification.status, "PENDING");
  assert.equal(notification.provider_message_id, null);
  // Advance only this synthetic job after proving the backoff was written.
  await result("make the synthetic retry due", service.from("job")
    .update({ run_at: new Date(0).toISOString() }).eq("id", job.id).eq("status", "QUEUED"));
}

async function assertSent(row, attempts) {
  const { job, notification } = await inspect(row);
  assert.equal(job.status, "DONE");
  assert.equal(job.attempts, attempts);
  assert.equal(notification.status, "SENT");
  assert.equal(notification.attempt_count, attempts);
  assert.equal(notification.provider_message_id, accepted.get(row.idempotency_key));
  assert.equal(calls.get(row.idempotency_key)?.length, attempts);
}

try {
  assert.equal((await drain(receipt)).retried, 1);
  assert.equal((await drain(receipt)).claimed, 0);
  await makeRetryDue(receipt, 1, "HTTP_503");

  assert.equal((await drain(receipt, true)).retried, 1);
  await makeRetryDue(receipt, 2, "RECEIPT_RECORD_FAILED");
  assert.equal((await drain(receipt)).done, 1);
  await assertSent(receipt, 3);

  const received = once(events, "decision-accepted", { signal: AbortSignal.timeout(8_000) });
  const interrupted = startWorker(decision);
  await Promise.race([received, interrupted.exit.then(() => { throw new Error("Worker stopped before provider acceptance"); })]);
  interrupted.child.kill("SIGKILL");
  assert.equal((await interrupted.exit).signal, "SIGKILL");
  const leased = await inspect(decision);
  assert.equal(leased.job.status, "RUNNING");
  assert.equal(leased.notification.status, "PROCESSING");
  assert.equal(leased.notification.provider_message_id, null);
  assert.ok(Date.parse(leased.job.lease_until) > Date.now(), "The interrupted worker still holds a lease");

  // Wait for the real database lease to expire before running a fresh worker.
  await pause(Date.parse(leased.job.lease_until) - Date.now() + 200);
  assert.equal((await drain(decision)).done, 1);
  await assertSent(decision, 2);
  assert.equal((await drain(decision)).claimed, 0);
  assert.equal((await drain(reminder)).done, 1);
  assert.equal((await drain(reminder)).claimed, 0);
  assert.equal(calls.get(reminder.idempotency_key)?.length, 1);
  assert.equal(accepted.size, 3);
  console.log("Local mail rehearsal passed. The sink accepted one application receipt, one decision notice, and one scheduled draft reminder.");
} finally {
  for (const child of children) child.kill("SIGKILL");
  sink.closeAllConnections();
  await new Promise((resolve) => sink.close(resolve));
}
