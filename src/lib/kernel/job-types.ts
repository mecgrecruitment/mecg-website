// Shared by the drain and by handlers; kept apart so handler modules do not import the drain.

export type ClaimedJob = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  lease_token: string | null;
  idempotency_key?: string | null;
};

type RpcResult<T> = PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>;
export type JobQueueClient = {
  storage?: { from(bucket: "candidate-photos" | "resumes"): { remove(paths: string[]): PromiseLike<{ error: unknown }> } };
  rpc(fn: "job_claim", args: { p_kind_filter: string[]; p_limit: number; p_lease_seconds: number }): RpcResult<ClaimedJob[]>;
  rpc(fn: "job_complete", args: { p_job_id: string; p_lease_token: string | null }): RpcResult<boolean>;
  rpc(fn: "job_fail", args: { p_job_id: string; p_error: string; p_retry_after: string; p_lease_token: string | null }): RpcResult<string>;
  rpc(fn: "job_dead", args: { p_job_id: string; p_error: string; p_lease_token: string | null }): RpcResult<boolean>;
  rpc(fn: "job_drain_record", args: Record<string, unknown>): RpcResult<null>;
  rpc(fn: string, args?: Record<string, unknown>): RpcResult<unknown>;
};

/** What a handler is given besides its payload: the queue's own database client. */
export type JobContext = { client: JobQueueClient };
export type JobHandler = (payload: Record<string, unknown>, job: ClaimedJob, context: JobContext) => Promise<void>;
export type JobHandlers = Readonly<Record<string, JobHandler>>;

/**
 * A failure with a stable upper-case category ("HTTP_503", "TIMEOUT"). The
 * category leads the stored error so the Board sees what failed without the
 * provider's response body. `permanent` skips the retries: the job goes straight
 * to DEAD because trying again cannot help.
 */
export class JobError extends Error {
  readonly category: string;
  readonly permanent: boolean;
  constructor(category: string, options: { permanent?: boolean; detail?: string } = {}) {
    super(options.detail ?? category);
    this.name = "JobError";
    this.category = category;
    this.permanent = options.permanent ?? false;
  }
}
