// One job kind per message type. Every handler ends in one Resend call whose
// Idempotency-Key is the job's own key (the stable ledger key for notification
// mail) or, for jobs without one, the job id, so a lease that expires after the
// provider accepted the message cannot send it twice.
//
// Business state never depends on these: the row that owes the email commits
// with its job, and a failed send only moves the job toward DEAD.

import { escapeHtml, sendEmailDetailed, wrapEmail } from "@/lib/email";
import { JobError, type ClaimedJob, type JobContext, type JobHandler } from "@/lib/kernel/job-types";
import { checkinThanksEmail, nextEventAfterCheckin } from "@/lib/checkin-thanks";
import { renderNotificationEmail } from "@/lib/notifications";
import { fetchPublicRecruitment, isApplicationWindowOpen } from "@/lib/public-recruitment";
import { reminderEmail } from "@/lib/reminder-email";

type Message = { to: string; subject: string; html: string; replyTo?: string };

export function mailIdempotencyKey(job: Pick<ClaimedJob, "id" | "idempotency_key">): string {
  return job.idempotency_key?.trim() || job.id;
}

// Resend answered or the network failed. Transient problems (timeouts, 5xx, 429,
// a provider not yet configured) retry with backoff; a 4xx other than 408/409/429
// means the message itself is wrong and retrying cannot help.
async function deliver(job: ClaimedJob, message: Message): Promise<string | null> {
  const result = await sendEmailDetailed({ ...message, idempotencyKey: mailIdempotencyKey(job) });
  if (result.delivered) return result.providerMessageId;
  const category = result.errorCategory ?? "UNKNOWN";
  throw new JobError(category, { permanent: !result.retryable && category !== "NOT_CONFIGURED" });
}

function text(payload: Record<string, unknown>, field: string): string {
  const value = payload[field];
  return typeof value === "string" ? value : "";
}

function requireText(payload: Record<string, unknown>, field: string): string {
  const value = text(payload, field);
  if (!value) throw new JobError("INVALID_PAYLOAD", { permanent: true, detail: `payload.${field} is required` });
  return value;
}

async function rpc(context: JobContext, fn: string, args: Record<string, unknown>) {
  const { data, error } = await context.client.rpc(fn, args);
  return { data, error };
}

// Outbox-backed mail (receipts, decisions, event cancellations, Speed Dating).
const notificationMail: JobHandler = async (payload, job, context) => {
  const notificationId = requireText(payload, "notification_id");
  const { data, error } = await rpc(context, "notification_mail_context", { p_notification_id: notificationId });
  if (error) {
    // P0002: the row or its source is gone. Retrying cannot bring it back.
    throw new JobError(error.code === "P0002" ? "SOURCE_MISSING" : "CONTEXT_FAILED", { permanent: error.code === "P0002" });
  }
  if (data === null || data === undefined) return; // already sent
  const providerId = await deliver(job, renderNotificationEmail(data));
  // Status flips to SENT when the job completes; the provider id is bookkeeping.
  const { error: recordError } = await rpc(context, "notification_record_sent", {
    p_notification_id: notificationId,
    p_provider_id: providerId,
  });
  if (recordError) throw new JobError("RECEIPT_RECORD_FAILED");
};

const boardMessage: JobHandler = async (payload, job, context) => {
  const applicationId = requireText(payload, "application_id");
  const subject = requireText(payload, "subject");
  const body = requireText(payload, "body");
  const { data, error } = await rpc(context, "message_mail_context", { p_application_id: applicationId });
  if (error) throw new JobError("CONTEXT_FAILED");
  const recipient = data as { name?: unknown; contact?: unknown } | null;
  if (!recipient || typeof recipient.name !== "string" || typeof recipient.contact !== "string" || !recipient.contact) {
    throw new JobError("RECIPIENT_MISSING", { permanent: true });
  }
  const html = wrapEmail(
    `<p>Hi ${escapeHtml(recipient.name)},</p>${body
      .split(/\n{2,}/)
      .map((paragraph) => `<p>${escapeHtml(paragraph).replaceAll("\n", "<br />")}</p>`)
      .join("")}`,
    { label: "Open your applicant portal", href: "https://mecgmichigan.com/applicant" },
  );
  await deliver(job, { to: recipient.contact, subject, html });
  const { error: recordError } = await rpc(context, "message_record_sent", {
    p_job_id: job.id,
    p_application_id: applicationId,
    p_kind: "BULK",
    p_recipient: recipient.contact,
    p_subject: subject,
  });
  if (recordError) throw new JobError("RECEIPT_RECORD_FAILED");
};

const reminder: JobHandler = async (payload, job) => {
  const kind = requireText(payload, "kind");
  const to = requireText(payload, "email");
  const dueAt = text(payload, "due_at");
  const due = dueAt && !Number.isNaN(Date.parse(dueAt))
    ? new Date(dueAt).toLocaleString("en-US", { dateStyle: "full", timeStyle: "short", timeZone: "America/Detroit" })
    : "soon";
  await deliver(job, { to, ...reminderEmail({ kind, name: text(payload, "name") || "there", detail: text(payload, "detail") }, due) });
};

const contact: JobHandler = async (payload, job) => {
  const name = requireText(payload, "name");
  const email = requireText(payload, "email");
  const subject = requireText(payload, "subject");
  const message = requireText(payload, "message");
  await deliver(job, {
    to: process.env.CONTACT_TO_EMAIL?.trim() || "mecg-board@umich.edu",
    replyTo: email,
    subject: `MECG website: ${subject}`,
    html: wrapEmail([
      `<p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>`,
      `<p><strong>Subject:</strong> ${escapeHtml(subject)}</p>`,
      `<p><strong>Message:</strong></p>`,
      `<p>${escapeHtml(message).replaceAll("\n", "<br>")}</p>`,
    ].join("")),
  });
};

// The next event is looked up when the message sends, not when the job is queued.
const checkinThanks: JobHandler = async (payload, job) => {
  const to = requireText(payload, "email");
  const recruitment = await fetchPublicRecruitment();
  const email = checkinThanksEmail({
    name: text(payload, "name"),
    next: nextEventAfterCheckin(recruitment.events),
    applicationsOpen: Boolean(recruitment.cycle && isApplicationWindowOpen(recruitment.cycle)),
  });
  await deliver(job, { to, ...email });
};

export const mailHandlers: Readonly<Record<string, JobHandler>> = {
  "mail.application_receipt": notificationMail,
  "mail.decision": notificationMail,
  "mail.event_cancelled": notificationMail,
  "mail.speed_dating_invitation": notificationMail,
  "mail.evaluation_assigned": notificationMail,
  "mail.board_message": boardMessage,
  "mail.reminder": reminder,
  "mail.contact": contact,
  "mail.checkin_thanks": checkinThanks,
};

export const MAIL_KINDS = Object.keys(mailHandlers) as readonly string[];
