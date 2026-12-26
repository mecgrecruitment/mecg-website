import { NOTIFICATION_BATCH_SIZE } from "@/lib/notification-worker";
import { parseDatabaseDateTime } from "@/lib/date-time";

type Worker = {
  startedAt: string;
  finishedAt: string | null;
  lastSuccessAt: string | null;
  outcome: "RUNNING" | "SUCCESS" | "DEGRADED" | "INTERRUPTED";
};
export type DeliverySummary = {
  checkedAt: string;
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  held: number;
  due: number;
  oldestDueAt: string | null;
  worker: Worker | null;
};

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const time = (value: unknown): value is string => typeof value === "string" && parseDatabaseDateTime(value) !== null;
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function validWorker(value: unknown): value is Worker {
  if (!object(value) || !time(value.startedAt) || (value.lastSuccessAt !== null && !time(value.lastSuccessAt))) return false;
  if (value.outcome === "RUNNING" || value.outcome === "INTERRUPTED") return value.finishedAt === null;
  return time(value.finishedAt) && Date.parse(value.finishedAt) >= Date.parse(value.startedAt)
    && (value.outcome === "DEGRADED" || (value.outcome === "SUCCESS" && value.lastSuccessAt === value.finishedAt));
}

// Do not turn a changed or partially deployed RPC into an empty queue.
export function parseDeliverySummary(value: unknown): DeliverySummary | null {
  if (!object(value) || !time(value.checkedAt) || !count(value.pending) || !count(value.processing)
    || !count(value.sent) || !count(value.failed) || !count(value.held) || !count(value.due)
    || value.held > value.failed || value.due > value.pending + value.processing
    || (value.worker !== null && !validWorker(value.worker))) return null;
  if (value.due > 0) {
    if (!time(value.oldestDueAt) || Date.parse(value.oldestDueAt) > Date.parse(value.checkedAt)) return null;
  } else if (value.oldestDueAt !== null) return null;
  if (validWorker(value.worker) && (Date.parse(value.worker.startedAt) > Date.parse(value.checkedAt)
    || (value.worker.finishedAt && Date.parse(value.worker.finishedAt) > Date.parse(value.checkedAt))
    || (value.worker.lastSuccessAt && Date.parse(value.worker.lastSuccessAt) > Date.parse(value.checkedAt)))) return null;
  return value as DeliverySummary;
}

// vercel.json schedules one shared run a day. Show the observed age and
// batch limit without predicting an inbox time or the team's plan.
export function deliveryBacklog(summary: DeliverySummary) {
  if (!summary.due) return null;
  if (summary.due > NOTIFICATION_BATCH_SIZE) {
    return `This cycle has ${summary.due} emails due. The daily worker handles up to ${NOTIFICATION_BATCH_SIZE} across all cycles per run. Ask the owner to check the backlog before a deadline.`;
  }
  if (!summary.worker) return "No worker run is recorded. Ask the owner to check the schedule.";
  const dayAgo = Date.parse(summary.checkedAt) - 24 * 60 * 60 * 1000;
  if (Date.parse(summary.worker.startedAt) < dayAgo) return "The last run started over a day ago. Ask the owner to check the schedule.";
  if (summary.oldestDueAt && Date.parse(summary.oldestDueAt) < dayAgo) return "An email has been due for over a day. Check the oldest item before a deadline.";
  return null;
}

export const queues = {
  all: "All emails",
  failed: "Needs attention",
  pending: "Queued",
  processing: "Processing",
  sent: "Accepted",
  due: "Due now",
} as const;

export type Queue = keyof typeof queues;
export function deliveryQueue(queue: string | undefined, summary: DeliverySummary | null): Queue {
  if (queue && Object.hasOwn(queues, queue) && (queue !== "due" || summary)) return queue as Queue;
  return summary?.failed ? "failed" : "all";
}

export function messagePage(value: string | undefined) {
  return value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

// The retry_notification SQL enforces the same cap.
export const MAX_SEND_ATTEMPTS = 8;

export function deliveryGuidance(category: string | null, held: boolean, attempt: number) {
  if (held) return "The provider may have accepted this email. Compare the recipient, time and message in Resend before taking any action. Retries are paused.";
  if (attempt >= MAX_SEND_ATTEMPTS) return "The retry limit has been reached. Ask the account owner to check the provider record.";
  if (category === "SOURCE_UNAVAILABLE") return "The original record, recipient or status no longer matches this email. Verify the current record before retrying.";
  if (category === "NOT_CONFIGURED") return "Ask the account owner to check the sending configuration before retrying.";
  if (category === "HTTP_429") return "The provider limited sending. Check the sending limit before retrying.";
  if (category === "HTTP_401" || category === "HTTP_403") return "Ask the account owner to check the sender and provider access.";
  return "Check the recipient and provider error before retrying.";
}
