import { NextRequest, NextResponse } from "next/server";
import { hasValidCronAuthorization } from "@/lib/cron-auth";
import { drainJobs, jobHandlers, type JobQueueClient } from "@/lib/kernel/jobs";
import { MAIL_KINDS } from "@/lib/kernel/mail-jobs";
import { operationalLog } from "@/lib/operational-log";
import { createAdminClient } from "@/lib/supabase/admin";

// Kept so an existing scheduler that still calls it keeps working: it now drains
// the mail jobs through the same queue as /api/jobs/drain. Notification rows are a
// delivery ledger; the jobs behind them carry the retries.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: NextRequest) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  if (!hasValidCronAuthorization(request.headers, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await drainJobs(createAdminClient() as unknown as JobQueueClient, jobHandlers, { kinds: MAIL_KINDS });
  if ("error" in summary) {
    operationalLog("error", { event: "cron.notifications_degraded", code: "CLAIM_FAILED" });
    return NextResponse.json({ error: "Could not claim mail jobs" }, { status: 500 });
  }
  if (summary.retried > 0 || summary.dead > 0 || summary.lost > 0) {
    operationalLog("error", { event: "cron.notifications_degraded", code: summary.dead > 0 ? "DELIVERY_FAILED" : "DEFERRED", detail: { ...summary } });
  }
  return NextResponse.json(summary);
}

export async function GET(request: NextRequest) { return run(request); }
export async function POST(request: NextRequest) { return run(request); }
