// Drains the `rush.job` queue: claim under a lease, run the handler for each
// kind, then complete or fail. Retries, DEAD and lease reclaim live in SQL
// (job_claim / job_fail / job_dead); this file decides how long to wait before a
// retry, which failures are permanent, and how much work fits in one invocation.

import { mailHandlers } from "@/lib/kernel/mail-jobs";
import { HEADSHOT_CLEANUP_JOB, removeRetiredHeadshot } from "@/lib/kernel/headshot-jobs";
import { JobError, type ClaimedJob, type JobContext, type JobHandlers, type JobQueueClient } from "@/lib/kernel/job-types";

export { JobError };
export type { ClaimedJob, JobContext, JobHandler, JobHandlers, JobQueueClient } from "@/lib/kernel/job-types";

// `echo` exists so the drain can be exercised end to end. Mail kinds live in
// mail-jobs.ts; other modules add theirs here.
export const jobHandlers: JobHandlers = {
  echo: async () => undefined,
  ...mailHandlers,
  [HEADSHOT_CLEANUP_JOB]: removeRetiredHeadshot,
};

export type DrainSummary = { claimed: number; done: number; retried: number; dead: number; lost: number };
export type DrainOptions = {
  /** Jobs claimed per round trip. Default 5, at most 50. */
  limit?: number;
  leaseSeconds?: number;
  /** Stop claiming new batches after this many milliseconds. Default 40 000. */
  budgetMs?: number;
  /** Restrict to some kinds (must have handlers). Default: every handled kind. */
  kinds?: readonly string[];
  /** Skip the heartbeat write (for a best-effort single-job nudge). */
  record?: boolean;
  now?: () => number;
};

export function retryDelaySeconds(attempts: number): number {
  return Math.min(30 * 2 ** Math.max(0, attempts - 1), 3600);
}

function describeError(error: unknown): string {
  if (error instanceof JobError) return `${error.category}: ${error.message}`.slice(0, 500);
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, 500);
}

async function runJob(job: ClaimedJob, handlers: JobHandlers, context: JobContext, leaseSeconds: number): Promise<unknown> {
  const handler = handlers[job.kind];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Stop waiting before the lease runs out so a hung handler is failed, not reclaimed under it.
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new JobError("TIMEOUT", { detail: "handler timed out" })), Math.max(1, leaseSeconds - 5) * 1000);
    });
    await Promise.race([handler!(job.payload ?? {}, job, context), deadline]);
    return null;
  } catch (caught) {
    return caught;
  } finally {
    clearTimeout(timer);
  }
}

export async function drainJobs(
  client: JobQueueClient,
  handlers: JobHandlers,
  options: DrainOptions = {},
): Promise<DrainSummary | { error: string }> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const startedIso = new Date(startedAt).toISOString();
  const summary: DrainSummary = { claimed: 0, done: 0, retried: 0, dead: 0, lost: 0 };
  const kinds = (options.kinds ?? Object.keys(handlers)).filter((kind) => kind in handlers);
  if (kinds.length === 0) return summary;
  const leaseSeconds = options.leaseSeconds ?? 60;
  const batch = Math.min(Math.max(options.limit ?? 5, 1), 50);
  const budgetMs = options.budgetMs ?? 40_000;
  const context: JobContext = { client };
  let claimError: string | null = null;

  // Each pass claims one small batch and finishes all of it, so a budget stop
  // never leaves claimed jobs holding a lease. Kinds without a handler are left
  // untouched and surface as overdue in job_health.
  while (now() - startedAt < budgetMs) {
    const { data, error } = await client.rpc("job_claim", { p_kind_filter: kinds, p_limit: batch, p_lease_seconds: leaseSeconds });
    if (error) {
      claimError = error.message ?? "job_claim failed";
      break;
    }
    const jobs = data ?? [];
    for (const job of jobs) {
      summary.claimed += 1;
      const failure = await runJob(job, handlers, context, leaseSeconds);
      if (failure === null) {
        const { data: completed, error: completeError } = await client.rpc("job_complete", { p_job_id: job.id, p_lease_token: job.lease_token });
        if (completeError || completed !== true) summary.lost += 1;
        else summary.done += 1;
        continue;
      }
      const message = describeError(failure);
      if (failure instanceof JobError && failure.permanent) {
        const { data: killed, error: deadError } = await client.rpc("job_dead", { p_job_id: job.id, p_error: message, p_lease_token: job.lease_token });
        if (deadError || killed !== true) summary.lost += 1;
        else summary.dead += 1;
        continue;
      }
      const { data: status, error: failError } = await client.rpc("job_fail", {
        p_job_id: job.id,
        p_error: message,
        p_retry_after: `${retryDelaySeconds(job.attempts)} seconds`,
        p_lease_token: job.lease_token,
      });
      if (failError || !status) summary.lost += 1;
      else if (status === "DEAD") summary.dead += 1;
      else summary.retried += 1;
    }
    if (jobs.length < batch) break;
  }

  if (options.record !== false) {
    try {
      await client.rpc("job_drain_record", {
        p_started_at: startedIso,
        p_claimed: summary.claimed,
        p_done: summary.done,
        p_retried: summary.retried,
        p_dead: summary.dead,
        p_lost: summary.lost,
        p_error: claimError,
      });
    } catch {
      // The heartbeat is advisory; a failed write must not fail the drain.
    }
  }
  if (claimError && summary.claimed === 0) return { error: claimError };
  return summary;
}
