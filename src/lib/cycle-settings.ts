import { parseDatabaseDateTime } from "./date-time";

export function isCycleRevision(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function readCycleSnapshot(value: unknown, cycle: { id: string; status: string }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.cycleId !== cycle.id || row.status !== cycle.status
    || !isCycleRevision(row.windowRevision) || !isCycleRevision(row.questionsRevision) || !isCycleRevision(row.phaseRevision)
    || (row.opensAt !== null && (typeof row.opensAt !== "string" || !parseDatabaseDateTime(row.opensAt)))
    || (row.closesAt !== null && (typeof row.closesAt !== "string" || !parseDatabaseDateTime(row.closesAt)))
    || !Array.isArray(row.questions)) return null;
  return {
    windowRevision: row.windowRevision, questionsRevision: row.questionsRevision, phaseRevision: row.phaseRevision,
    opensAt: row.opensAt, closesAt: row.closesAt, questions: row.questions,
  };
}

export function isSettingsReceipt(value: unknown, cycleId: string, action: string, expectedRevision: string, status?: string):
  value is { cycleId: string; action: string; previousRevision: string; revision: string; status: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return row.cycleId === cycleId && row.action === action && row.previousRevision === expectedRevision
    && isCycleRevision(row.revision) && typeof row.status === "string" && Boolean(row.status)
    && (status === undefined || (status === row.status && row.revision !== expectedRevision));
}
