// The verifier runs the production worker in a child so it can interrupt it
// between provider acceptance and the database acknowledgement.
import assert from "node:assert/strict";
import { drainJobs, jobHandlers } from "../../src/lib/kernel/jobs.ts";
import { localReleaseClient, localRehearsalUrl } from "./local-release-target.mjs";

assert.ok(process.send, "Start this worker through the local mail verifier");
const api = localRehearsalUrl(process.env.MECG_REHEARSAL_API);
const sink = localRehearsalUrl(process.env.MECG_REHEARSAL_SINK);
assert.notEqual(api.origin, sink.origin);

process.env.RESEND_API_KEY = "synthetic-release-key";
process.env.RESEND_FROM_EMAIL = "MECG rehearsal <synthetic-sender@example.invalid>";
const realFetch = globalThis.fetch;
let failReceipt = process.env.MECG_REHEARSAL_FAIL_RECEIPT === "1";
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === "https://api.resend.com/emails") {
    return realFetch(new URL("/emails", sink), init);
  }
  assert.equal(url.origin, api.origin, "The rehearsal worker cannot reach a non-local provider");
  if (failReceipt && url.pathname === "/rest/v1/rpc/notification_record_sent") {
    failReceipt = false;
    return Response.json({ code: "REHEARSAL", message: "Synthetic receipt write failure" }, { status: 503 });
  }
  return realFetch(input, init);
};

const client = localReleaseClient(api, process.env.MECG_REHEARSAL_SERVICE_KEY);
const summary = await drainJobs(client, jobHandlers, {
  kinds: [process.env.MECG_REHEARSAL_KIND],
  leaseSeconds: 12,
});
process.send(summary);
