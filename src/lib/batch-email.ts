import "server-only";
import { MESSAGE_BATCH_SIZE } from "./message-contract";

type Email = { to: string; subject: string; html: string };

export function batchEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim());
}

// POST /emails/batch preserves array order. Each address gets its own
// envelope. Never infer a success from the HTTP code alone.
// https://resend.com/docs/api-reference/emails/send-batch-emails
export async function sendEmailBatch(emails: Email[], key: string): Promise<boolean[]> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const replyTo = process.env.RECRUITMENT_REPLY_TO?.trim() || process.env.CONTACT_TO_EMAIL?.trim();
  if (!apiKey || !from || !emails.length || emails.length > MESSAGE_BATCH_SIZE || !key) {
    throw new Error("Invalid email batch");
  }
  const unknown = emails.map(() => false);
  try {
    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(emails.map(({ to, subject, html }) => ({
        from, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}),
      }))),
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return unknown;
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("data" in body) || !Array.isArray(body.data)
      || body.data.length !== emails.length) return unknown;
    const ids = body.data.map((item: unknown) => item && typeof item === "object" && "id" in item
      && typeof item.id === "string" ? item.id.trim() : "");
    if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return unknown;
    return emails.map(() => true);
  } catch {
    // An interrupted response cannot distinguish rejection from acceptance.
    return unknown;
  }
}
