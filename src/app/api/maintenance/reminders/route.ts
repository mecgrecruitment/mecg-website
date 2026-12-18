import { NextRequest, NextResponse } from "next/server";
import { hasValidCronAuthorization } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { drainSoon } from "@/lib/kernel/drain-soon";

// Queues the nudges rush.pending_reminders identifies. The database decides who
// is owed a reminder and records the claim and the mail job in one transaction
// (rush.enqueue_reminders), so a reminder is never claimed without being queued
// and never sent twice. The drain sends them with retries; one that cannot be
// sent ends up DEAD on the Board's job health view instead of being lost.
//
// Guarded by CRON_SECRET rather than a session, and fails closed when the
// secret is unset, matching prune-resumes. Vercel Cron issues a GET; that is
// safe here only because the route ignores cookies entirely and admits nothing
// without the shared secret, so it is not CSRF-reachable.
export const dynamic = "force-dynamic";

async function run(request: NextRequest) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    console.error("reminders: CRON_SECRET is unset, refusing to run");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!hasValidCronAuthorization(request.headers, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await createAdminClient().rpc("enqueue_reminders");
  if (error || typeof data !== "number") {
    console.error("enqueue_reminders failed", error ?? new Error("unexpected result"));
    return NextResponse.json({ error: "Could not queue reminders" }, { status: 500 });
  }
  if (data > 0) drainSoon(["mail.reminder"]);
  return NextResponse.json({ queued: data });
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
