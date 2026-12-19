import { NextRequest, NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { randomUUID } from "node:crypto";
import { drainSoon } from "@/lib/kernel/drain-soon";
import { isPipelineStatus, type PipelineStatus } from "@/lib/workflow";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsedBody = await readJsonBody(req, 32 * 1024);
  if (parsedBody.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  if (parsedBody.error || !parsedBody.data || typeof parsedBody.data !== "object" || Array.isArray(parsedBody.data)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = parsedBody.data as Record<string, unknown>;
  const cycleId = typeof body.cycleId === "string" ? body.cycleId : "";
  if (!cycleId || !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const statuses = Array.isArray(body.statuses) ? body.statuses.filter((value): value is PipelineStatus => typeof value === "string" && isPipelineStatus(value)) : [];
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.body === "string" ? body.body.trim() : "";
  if (!statuses.length) return NextResponse.json({ error: "Pick at least one pipeline status" }, { status: 400 });
  if (!subject || subject.length > 200) return NextResponse.json({ error: "A subject of up to 200 characters is required" }, { status: 400 });
  if (!message || message.length > 5000) return NextResponse.json({ error: "A message of up to 5000 characters is required" }, { status: 400 });

  const supplied = req.headers.get("idempotency-key")?.trim().toLowerCase();
  if (supplied && !UUID.test(supplied)) return NextResponse.json({ error: "Idempotency-Key must be a UUID." }, { status: 400 });

  // Recipients, one mail job each and the audit event commit in one transaction;
  // sending happens in the drain. A retry with the same key replays this result.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cmd_send_board_message", {
    p_command_id: supplied ?? randomUUID(),
    p_cycle_id: cycleId,
    p_statuses: statuses,
    p_subject: subject,
    p_body: message,
  });
  if (error) {
    if (error.code === "P0001" && error.hint === "RATE_LIMITED") return NextResponse.json({ error: error.message }, { status: 429 });
    if (error.code === "P0001" || error.code === "22023") return NextResponse.json({ error: error.message }, { status: 400 });
    if (error.code === "42501") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("bulk message enqueue failed", error);
    return NextResponse.json({ error: "Could not queue the message" }, { status: 500 });
  }
  const queued = data && typeof data === "object" && !Array.isArray(data) && typeof data.queued === "number" ? data.queued : null;
  if (queued === null) return NextResponse.json({ error: "Could not queue the message" }, { status: 500 });
  if (queued > 0) drainSoon(["mail.board_message"]);
  return NextResponse.json({ queued });
}
