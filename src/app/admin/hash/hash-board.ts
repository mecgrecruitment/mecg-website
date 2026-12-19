// Reads the answer of rush.q_hash_board(cycle). Anything unexpected is treated as
// absent rather than guessed, so a malformed answer can only show less.

export type HashBoard = {
  panelOnly: boolean;
  /** Active members by role. Counts only: nobody is named. */
  activeMembersByRole: Record<string, number>;
  /** Decision readiness by application id (final stage, hash-panel viewers only). */
  readiness: Map<string, boolean>;
  /** Active recusals by application id (never for a blind viewer). */
  recusalCounts: Map<string, number>;
  /** Observation counts only for blind review. */
  impressionCounts: Map<string, number>;
};

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export function readHashBoard(value: unknown): HashBoard {
  const record = isObject(value) ? value : {};
  const roles: Record<string, number> = {};
  if (isObject(record.activeMembersByRole)) {
    for (const [role, count] of Object.entries(record.activeMembersByRole)) if (typeof count === "number" && Number.isFinite(count)) roles[role] = count;
  }
  const readiness = new Map<string, boolean>();
  if (isObject(record.readiness)) {
    for (const [id, ready] of Object.entries(record.readiness)) if (typeof ready === "boolean") readiness.set(id, ready);
  }
  const recusalCounts = new Map<string, number>();
  if (isObject(record.recusalCounts)) {
    for (const [id, count] of Object.entries(record.recusalCounts)) if (typeof count === "number" && count > 0) recusalCounts.set(id, count);
  }
  const impressionCounts = new Map<string, number>();
  if (isObject(record.impressionCounts)) {
    for (const [id, count] of Object.entries(record.impressionCounts)) {
      if (typeof count === "number" && Number.isSafeInteger(count) && count > 0) impressionCounts.set(id, count);
    }
  }
  return { panelOnly: record.panelOnly === true, activeMembersByRole: roles, readiness, recusalCounts, impressionCounts };
}

/** Application ids the stage already has a vote on, from rush.q_hash_deliberation. */
export function readVotedApplicationIds(value: unknown): string[] {
  const ids = isObject(value) && Array.isArray(value.votedApplicationIds) ? value.votedApplicationIds : [];
  return ids.filter((id): id is string => typeof id === "string");
}
