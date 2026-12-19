import { JobError, type JobHandler } from "@/lib/kernel/job-types";

export const HEADSHOT_CLEANUP_JOB = "storage.headshot_cleanup";
export const RESUME_CLEANUP_JOB = "storage.resume_cleanup";

function removeRetiredDocument(options: {
  bucket: "candidate-photos" | "resumes";
  lookup: "headshot_cleanup_target" | "resume_cleanup_target";
  confirm: "confirm_headshot_removal" | "confirm_resume_removal";
  errorPrefix: "HEADSHOT" | "RESUME";
}): JobHandler {
  const { bucket, lookup, confirm, errorPrefix } = options;
  return async (_payload, job, { client }) => {
    const { data: path, error: lookupError } = await client.rpc(lookup, {
      p_job_id: job.id,
      p_lease_token: job.lease_token,
    });
    if (lookupError) throw new JobError(`${errorPrefix}_LOOKUP_FAILED`);
    if (path === null) return;
    if (typeof path !== "string" || !path) throw new JobError(`${errorPrefix}_LOOKUP_INVALID`);

    const first = await client.rpc(confirm, { target_path: path });
    if (first.error || typeof first.data !== "boolean") throw new JobError(`${errorPrefix}_CONFIRM_FAILED`);
    if (first.data) return;

    if (!client.storage) throw new JobError(`${errorPrefix}_STORAGE_UNAVAILABLE`);
    const { error: removalError } = await client.storage.from(bucket).remove([path]);
    if (removalError) throw new JobError(`${errorPrefix}_REMOVE_FAILED`);

    const confirmed = await client.rpc(confirm, { target_path: path });
    if (confirmed.error || confirmed.data !== true) throw new JobError(`${errorPrefix}_CONFIRM_FAILED`);
  };
}

export const documentCleanupHandlers = {
  [HEADSHOT_CLEANUP_JOB]: removeRetiredDocument({
    bucket: "candidate-photos",
    lookup: "headshot_cleanup_target",
    confirm: "confirm_headshot_removal",
    errorPrefix: "HEADSHOT",
  }),
  [RESUME_CLEANUP_JOB]: removeRetiredDocument({
    bucket: "resumes",
    lookup: "resume_cleanup_target",
    confirm: "confirm_resume_removal",
    errorPrefix: "RESUME",
  }),
};
