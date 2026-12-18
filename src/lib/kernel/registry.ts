import { defineCommand, createCommandRegistry, type Validation } from "@/lib/kernel/command";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jobRetryInput(input: unknown): Validation<{ jobId: string }> {
  const jobId = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>).jobId : undefined;
  return typeof jobId === "string" && UUID.test(jobId) ? { ok: true, value: { jobId: jobId.toLowerCase() } } : { ok: false, error: "A job id is required." };
}

// Every command reachable through POST /api/cmd/[name].
export const commands = createCommandRegistry([
  // Put a DEAD job back in the queue. Authority is decided in SQL (cmd_job_retry):
  // MANAGE_CYCLE in the job's cycle, or Owner for jobs that belong to no cycle.
  defineCommand({
    name: "job.retry",
    input: jobRetryInput,
    rpc: "cmd_job_retry",
    args: (input) => ({ p_job_id: input.jobId }),
    rateLimit: { bucket: "cmd-job-retry" },
  }),
]);
