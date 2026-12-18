// Drains the `rush.job` queue: claim under a lease, run the handler for each
// kind, then complete or fail. Retries, DEAD and lease reclaim live in SQL
// (job_claim / job_fail); this file only decides how long to wait before a retry.

export type ClaimedJob = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  lease_token: string | null;
};

export type JobHandler = (payload: Record<string, unknown>, job: ClaimedJob) => Promise<void>;
export type JobHandlers = Readonly<Record<string, JobHandler>>;

type RpcResult<T> = PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>;
export type JobQueueClient = {
  rpc(fn: "job_claim", args: { p_kind_filter: string[]; p_limit: number; p_lease_seconds: number }): RpcResult<ClaimedJob[]>;
  rpc(fn: "job_complete", args: { p_job_id: string; p_lease_token: string | null }): RpcResult<boolean>;
  rpc(fn: "job_fail", args: { p_job_id: string; p_error: string; p_retry_after: string; p_lease_token: string | null }): RpcResult<string>;
};

// `echo` exists so the drain can be exercised end to end. Real kinds (mail,
// reminders) are added here by the steps that enqueue them.
export const jobHandlers: JobHandlers = {
  echo: async () => undefined,
};

export type DrainSummary = { claimed: number; done: number; retried: number; dead: number; lost: number };

export function retryDelaySeconds(attempts: number): number {
  return Math.min(30 * 2 ** Math.max(0, attempts - 1), 3600);
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, 500);
}

export async function drainJobs(
  client: JobQueueClient,
  handlers: JobHandlers,
  options: { limit?: number; leaseSeconds?: number } = {},
): Promise<DrainSummary | { error: string }> {
  const kinds = Object.keys(handlers);
  const summary: DrainSummary = { claimed: 0, done: 0, retried: 0, dead: 0, lost: 0 };
  if (kinds.length === 0) return summary;
  const leaseSeconds = options.leaseSeconds ?? 60;
  // Kinds without a handler are left untouched so they surface as overdue in job_health.
  const { data, error } = await client.rpc("job_claim", {
    p_kind_filter: kinds,
    p_limit: Math.min(Math.max(options.limit ?? 10, 1), 50),
    p_lease_seconds: leaseSeconds,
  });
  if (error) return { error: error.message ?? "job_claim failed" };

  for (const job of data ?? []) {
    summary.claimed += 1;
    let failure: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Stop waiting before the lease runs out so a hung handler is failed, not reclaimed under it.
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("handler timed out")), Math.max(1, leaseSeconds - 5) * 1000);
      });
      await Promise.race([handlers[job.kind]!(job.payload ?? {}, job), deadline]);
    } catch (caught) {
      failure = describeError(caught);
    } finally {
      clearTimeout(timer);
    }

    if (failure === null) {
      const { data: completed, error: completeError } = await client.rpc("job_complete", { p_job_id: job.id, p_lease_token: job.lease_token });
      if (completeError || completed !== true) summary.lost += 1;
      else summary.done += 1;
      continue;
    }
    const { data: status, error: failError } = await client.rpc("job_fail", {
      p_job_id: job.id,
      p_error: failure,
      p_retry_after: `${retryDelaySeconds(job.attempts)} seconds`,
      p_lease_token: job.lease_token,
    });
    if (failError || !status) summary.lost += 1;
    else if (status === "DEAD") summary.dead += 1;
    else summary.retried += 1;
  }
  return summary;
}
