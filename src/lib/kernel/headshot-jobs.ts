import { JobError, type JobHandler } from "@/lib/kernel/job-types";

export const HEADSHOT_CLEANUP_JOB = "storage.headshot_cleanup";

export const removeRetiredHeadshot: JobHandler = async (_payload, job, { client }) => {
  const { data: path, error: lookupError } = await client.rpc("headshot_cleanup_target", {
    p_job_id: job.id,
    p_lease_token: job.lease_token,
  });
  if (lookupError) throw new JobError("HEADSHOT_LOOKUP_FAILED");
  if (path === null) return;
  if (typeof path !== "string" || !path) throw new JobError("HEADSHOT_LOOKUP_INVALID");

  const first = await client.rpc("confirm_headshot_removal", { target_path: path });
  if (first.error) throw new JobError("HEADSHOT_CONFIRM_FAILED");
  if (first.data === true) return;

  if (!client.storage) throw new JobError("HEADSHOT_STORAGE_UNAVAILABLE");
  const { error: removalError } = await client.storage.from("candidate-photos").remove([path]);
  if (removalError) throw new JobError("HEADSHOT_REMOVE_FAILED");

  const confirmed = await client.rpc("confirm_headshot_removal", { target_path: path });
  if (confirmed.error || confirmed.data !== true) throw new JobError("HEADSHOT_CONFIRM_FAILED");
};
