import { NextRequest, NextResponse } from "next/server";
import { hasValidCronAuthorization } from "@/lib/cron-auth";
import { drainJobs, jobHandlers, type JobQueueClient } from "@/lib/kernel/jobs";
import { operationalLog } from "@/lib/operational-log";
import { createAdminClient } from "@/lib/supabase/admin";

// Claims due jobs under a lease and runs their handlers. Guarded by CRON_SECRET
// and fails closed when it is unset, like the maintenance routes. Safe to call
// from several schedulers at once: job_claim uses SKIP LOCKED.
export const dynamic = "force-dynamic";
// The drain stops claiming after ~40 s (see drainJobs), so a minute is enough headroom.
export const maxDuration = 60;

async function run(request: NextRequest) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    console.error("jobs/drain: CRON_SECRET is unset, refusing to run");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!hasValidCronAuthorization(request.headers, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const client = createAdminClient() as unknown as JobQueueClient;
  const summary = await drainJobs(client, jobHandlers);
  if ("error" in summary) {
    operationalLog("error", { event: "jobs.drain_failed", code: "CLAIM_FAILED" });
    return NextResponse.json({ error: "Could not claim jobs" }, { status: 500 });
  }
  if (summary.dead > 0 || summary.lost > 0) {
    operationalLog("error", { event: "jobs.drain_degraded", code: summary.dead > 0 ? "JOB_DEAD" : "LEASE_LOST", detail: { ...summary } });
  }
  return NextResponse.json(summary);
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
