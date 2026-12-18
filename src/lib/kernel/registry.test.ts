import assert from "node:assert/strict";
import test from "node:test";
import { commands } from "./registry.ts";

test("job.retry is registered against its command function and a rate limit", () => {
  const command = commands.get("job.retry")!;
  assert.equal(command.rpc, "cmd_job_retry");
  assert.ok(command.rateLimit);
  assert.deepEqual(command.args?.({ jobId: "x" }), { p_job_id: "x" });
});

test("job.retry accepts only a job uuid", () => {
  const { input } = commands.get("job.retry")!;
  assert.deepEqual(input({ jobId: "7F9B2F0E-5C1D-4B7A-9C53-0E5F0C1A2B3D" }), { ok: true, value: { jobId: "7f9b2f0e-5c1d-4b7a-9c53-0e5f0c1a2b3d" } });
  for (const bad of [null, {}, { jobId: 5 }, { jobId: "not-a-uuid" }, []]) assert.equal(input(bad).ok, false);
});
