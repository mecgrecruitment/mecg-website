// Mirrors begin_notification_run. This limit is shared across cycles.
export const NOTIFICATION_BATCH_SIZE = 25;

type Batch = { runId: string; ids: string[]; held: number };

export function parseNotificationBatch(value: unknown): Batch | "busy" | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.busy === true && Object.keys(row).length === 1) return "busy";
  if (typeof row.runId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.runId)
    || typeof row.held !== "number" || !Number.isSafeInteger(row.held) || row.held < 0 || row.held > 100
    || !Array.isArray(row.ids) || row.ids.length > NOTIFICATION_BATCH_SIZE || new Set(row.ids).size !== row.ids.length
    || !row.ids.every((id) => typeof id === "string" && id.trim().length > 0 && id.length <= 200)) return null;
  return { runId: row.runId, ids: row.ids, held: row.held };
}

// A transport error can include recipients, provider response bodies or URLs.
// Preserve only known database operation names and diagnostic codes.
export function notificationFailureCategory(error: unknown) {
  return error instanceof Error && /^(?:claim|complete)_notification failed: (?:[0-9A-Z]{5,12}|unknown)$/.test(error.message)
    ? error.message : "UNCONFIRMED";
}
