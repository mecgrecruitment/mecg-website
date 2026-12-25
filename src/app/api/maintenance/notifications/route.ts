import { NextRequest, NextResponse } from "next/server";
import { hasValidCronAuthorization } from "@/lib/cron-auth";
import { deliverNotification } from "@/lib/notifications";
import { notificationFailureCategory, parseNotificationBatch } from "@/lib/notification-worker";
import { operationalLog } from "@/lib/operational-log";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Log the database code only; the message can carry row values.
function queueFailureCode(error: { code?: string } | null) {
  if (!error) return "MALFORMED_BATCH";
  return error.code && /^[0-9A-Z]{5,12}$/.test(error.code) ? error.code : "unknown";
}

async function run(request: NextRequest) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  if (!hasValidCronAuthorization(request.headers, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("begin_notification_run");
  const batch = error ? null : parseNotificationBatch(data);
  if (!batch) {
    operationalLog("error", { event: "cron.notifications_degraded", code: "QUEUE_UNAVAILABLE", detail: { dbCode: queueFailureCode(error) } });
    return NextResponse.json({ error: "Could not load notification queue" }, { status: 503 });
  }
  if (batch === "busy") return NextResponse.json({ busy: true, processed: 0 });

  let delivered = 0;
  let deferred = 0;
  let failed = 0;
  let skipped = 0;
  let category: string | null = null;
  for (const notificationId of batch.ids) {
    try {
      const result = await deliverNotification(supabase, notificationId);
      if (result.delivered) delivered += 1;
      else if (result.status === "FAILED") failed += 1;
      else if (result.status === "PENDING") deferred += 1;
      else skipped += 1;
    } catch (deliveryError) {
      failed += 1;
      category = notificationFailureCategory(deliveryError);
      operationalLog("warn", { event: "notification.attempt_unconfirmed", requestId: batch.runId, resourceId: notificationId, code: category });
    }
  }

  const counts = { processed: batch.ids.length, delivered, deferred, failed, skipped, held: batch.held };
  const healthy = !failed && !deferred && !batch.held;
  const finished = await supabase.rpc("finish_notification_run", { target_run_id: batch.runId, healthy });
  const recorded = !finished.error && finished.data === true;
  if (!healthy || !recorded) {
    operationalLog("error", {
      event: "cron.notifications_degraded",
      requestId: batch.runId,
      code: !recorded ? "FINISH_UNCONFIRMED" : failed ? "DELIVERY_FAILED" : batch.held ? "REVIEW_REQUIRED" : "DEFERRED",
      detail: { ...counts, category },
    });
  }
  return NextResponse.json(counts, { status: healthy && recorded ? 200 : 503 });
}

export async function GET(request: NextRequest) { return run(request); }
export async function POST(request: NextRequest) { return run(request); }
