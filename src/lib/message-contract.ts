import { parseDatabaseDateTime } from "@/lib/date-time";
import { isPipelineStatus } from "@/lib/workflow";

export const MAX_MESSAGE_RECIPIENTS = 300;
export const MESSAGE_BATCH_SIZE = 100;

export type MessageRecipient = { name: string; email: string; status: string };
export type MessageReview = { reviewId: string; snapshot: string; recipients: MessageRecipient[] };
export type MessageReceipt = { cycleId: string; total: number; accepted: number; recorded: number };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function isReviewId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
}

export function parseMessageReview(value: unknown): MessageReview | null {
  if (!record(value) || !isReviewId(value.reviewId) || typeof value.snapshot !== "string"
    || !/^[a-f0-9]{64}$/.test(value.snapshot) || !Array.isArray(value.recipients)
    || !value.recipients.length || value.recipients.length > MAX_MESSAGE_RECIPIENTS
    || !value.recipients.every((r) => record(r) && typeof r.name === "string" && typeof r.email === "string"
      && r.email.trim() && typeof r.status === "string" && isPipelineStatus(r.status))) return null;
  return { reviewId: value.reviewId, snapshot: value.snapshot, recipients: value.recipients };
}

function validCount(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

export function parseMessageReceipt(value: unknown, cycleId: string): MessageReceipt | null {
  if (!record(value) || value.cycleId !== cycleId || !validCount(value.total) || !validCount(value.recorded)
    || !validCount(value.accepted) || !value.total || value.total > MAX_MESSAGE_RECIPIENTS
    || value.recorded > value.total || value.accepted > value.recorded) return null;
  return { cycleId, total: value.total, recorded: value.recorded, accepted: value.accepted };
}

export function confirmedMessageReceipt(value: unknown, cycleId: string, review: MessageReview) {
  if (!record(value) || value.reviewId !== review.reviewId) return null;
  const receipt = parseMessageReceipt(value.receipt, cycleId);
  return receipt?.total === review.recipients.length ? receipt : null;
}

export function parseSendHistory(value: unknown, cycleId: string) {
  if (!Array.isArray(value)) return null;
  const sends = [];
  for (const row of value) {
    if (!record(row) || typeof row.mutation_key !== "string" || !row.mutation_key.startsWith("message:")
      || typeof row.created_at !== "string" || !parseDatabaseDateTime(row.created_at)) return null;
    const id = row.mutation_key.slice("message:".length);
    const receipt = parseMessageReceipt(row.result, cycleId);
    if (!isReviewId(id) || !receipt) return null;
    sends.push({ id, startedAt: row.created_at, ...receipt });
  }
  return sends;
}
