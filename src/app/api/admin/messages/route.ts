import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { escapeHtml, wrapEmail } from "@/lib/email";
import { batchEmailConfigured, sendEmailBatch } from "@/lib/batch-email";
import { isPipelineStatus, type PipelineStatus } from "@/lib/workflow";
import { isReviewId, MAX_MESSAGE_RECIPIENTS, MESSAGE_BATCH_SIZE, parseMessageReceipt } from "@/lib/message-contract";
import { operationalLog } from "@/lib/operational-log";

const privateHeaders = { "Cache-Control": "private, no-store" };

function reject(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: privateHeaders });
}

// Read the actor's own receipt. There is deliberately no send path in GET.
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return reject("Unauthorized", 401);
  const cycleId = req.nextUrl.searchParams.get("cycleId");
  const reviewId = req.nextUrl.searchParams.get("reviewId");
  if (!cycleId || !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS")) return reject("Forbidden", 403);
  if (!isReviewId(reviewId)) return reject("Invalid review", 400);
  const supabase = await createClient();
  const { data, error } = await supabase.from("mutation_receipts").select("result")
    .eq("actor_id", user.id).eq("operation", "BULK_MESSAGE").eq("mutation_key", `message:${reviewId}`).maybeSingle();
  const receipt = error ? null : parseMessageReceipt(data?.result, cycleId);
  if (!receipt) return reject("No matching send record is available.", 503);
  return NextResponse.json({ reviewId, receipt }, { headers: privateHeaders });
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return reject("Unauthorized", 401);
  const parsed = await readJsonBody(req, 32 * 1024);
  if (parsed.error === "too_large") return reject("Payload is too large", 413);
  if (parsed.error || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    return reject("Invalid payload", 400);
  }
  const body = parsed.data as Record<string, unknown>;
  const { cycleId, action } = body;
  if (typeof cycleId !== "string" || !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS")) return reject("Forbidden", 403);
  if (action !== "review" && action !== "send") return reject("Review the recipients before sending.", 400);
  if (!Array.isArray(body.statuses) || !body.statuses.length || !body.statuses.every((s): s is PipelineStatus =>
    typeof s === "string" && isPipelineStatus(s))) return reject("Choose valid application stages.", 400);
  const statuses = [...new Set(body.statuses)].sort();
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.body === "string" ? body.body.trim() : "";
  if (!subject || subject.length > 200 || /[\r\n]/.test(subject)) return reject("Enter a single-line subject of up to 200 characters.", 400);
  if (!message || message.length > 5000) return reject("Enter a message of up to 5,000 characters.", 400);

  const reviewId = action === "review" ? randomUUID() : body.reviewId;
  if (!isReviewId(reviewId)) return reject("Review the recipients before sending.", 400);
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("applications")
    .select("id,status,pnms!inner(name,contact)")
    .eq("cycle_id", cycleId).in("status", statuses).order("id").limit(MAX_MESSAGE_RECIPIENTS + 1);
  if (error) return reject("Couldn’t check recipients. No email was sent.", 503);
  if (rows.length > MAX_MESSAGE_RECIPIENTS) return reject(`Narrow the selection to ${MAX_MESSAGE_RECIPIENTS} applicants or fewer.`, 400);
  if (!rows.length) return reject("No applicants match these stages. Refresh and review the list.", 400);
  const recipients = rows.map(({ status, pnms }) => ({ status, name: pnms.name, email: pnms.contact.trim() }));
  if (recipients.some(({ email }) => !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email))) {
    return reject("Check the selected applicants’ email addresses before sending.", 400);
  }
  if (new Set(recipients.map(({ email }) => email.toLowerCase())).size !== recipients.length) {
    return reject("More than one application uses the same email address. Check the roster before sending.", 400);
  }

  // This digest detects edits and same-size audience swaps. Authorization
  // comes from current membership and a new RLS-scoped query on both calls.
  const snapshot = createHash("sha256").update(JSON.stringify([
    reviewId, user.id, cycleId, statuses, subject, message, rows.map(({ id }) => id), recipients,
  ])).digest("hex");
  if (action === "review") return NextResponse.json({ reviewId, snapshot, recipients }, { headers: privateHeaders });
  if (body.snapshot !== snapshot) return reject("The message or recipient list changed. Review it again before sending.", 412);
  if (!batchEmailConfigured()) return reject("Email is unavailable. No email was sent.", 503);
  const claim = await supabase.rpc("claim_message_send", {
    target_cycle_id: cycleId, review_id: reviewId, recipient_count: rows.length,
  });
  if (claim.error || claim.data !== true) return reject("This send could not be reserved. Check its status.", 409);

  const content = message.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replaceAll("\n", "<br />")}</p>`).join("");
  // Keep the batches sequential. A failed acknowledgement stops the run.
  let accepted = 0;
  for (let start = 0; start < rows.length; start += MESSAGE_BATCH_SIZE) {
    const batch = recipients.slice(start, start + MESSAGE_BATCH_SIZE);
    const results = await sendEmailBatch(batch.map(({ email, name }) => ({
      to: email, subject, html: wrapEmail(`<p>Hi ${escapeHtml(name)},</p>${content}`,
        { label: "Open your applicant portal", href: "https://mecgmichigan.com/applicant" }),
    })), `mecg-bulk:${reviewId}:${start}`);
    if (results.length !== batch.length || !results.every((result) => typeof result === "boolean")) {
      operationalLog("error", { event: "message.provider_unconfirmed", requestId: reviewId, cycleId, code: "INVALID_BATCH" });
      return reject("The provider response is incomplete. Check the send record before sending again.", 502);
    }
    accepted += results.filter(Boolean).length;
    const log = await supabase.rpc("record_message_batch", {
      target_cycle_id: cycleId, review_id: reviewId, message_subject: subject, start_offset: start,
      outcomes: batch.map(({ email }, i) => ({ id: rows[start + i].id, recipient: email, accepted: results[i] === true })),
    });
    const receipt = log.error ? null : parseMessageReceipt(log.data, cycleId);
    if (!receipt || receipt.total !== rows.length || receipt.recorded !== start + batch.length || receipt.accepted !== accepted) {
      operationalLog("error", { event: "message.log_unconfirmed", requestId: reviewId, cycleId, code: "LOG_UNAVAILABLE" });
      return reject("The send record is incomplete. Check the provider before sending again.", 502);
    }
    if (receipt.accepted < receipt.recorded || receipt.recorded === receipt.total) {
      return NextResponse.json({ reviewId, receipt }, { headers: privateHeaders });
    }
  }
  return reject("Check the send record before sending again.", 502);
}
