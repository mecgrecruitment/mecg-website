import { after } from "next/server";
import { drainJobs, jobHandlers, type JobQueueClient } from "@/lib/kernel/jobs";

// Best-effort nudge after the response is sent: run the jobs a request just
// queued so the applicant does not wait for the next scheduled drain. It is an
// optimisation only. The job is already committed, the per-minute drain (or the
// daily Vercel cron) processes it if this never runs, and a failure here is
// logged without touching the response.
export function drainSoon(kinds: readonly string[]) {
  after(async () => {
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const summary = await drainJobs(createAdminClient() as unknown as JobQueueClient, jobHandlers, {
        kinds,
        limit: 5,
        budgetMs: 15_000,
        record: false,
      });
      if ("error" in summary) console.error("immediate job drain failed to claim", { kinds });
    } catch (error) {
      console.error("immediate job drain failed", error instanceof Error ? error.name : "unknown");
    }
  });
}
