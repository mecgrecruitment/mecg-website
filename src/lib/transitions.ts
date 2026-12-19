import { withWorkspaceCycle } from "./workspace-cycle-url.ts";

// The database enforces the state transitions and readiness checks. These rows
// shape the choices shown in the UI.

export type Machine = "cycle" | "round" | "application";

export type TransitionRow = {
  machine: Machine;
  from: string;
  to: string;
  capability: string;
  readinessCheck: string | null;
};

export const CYCLE_STATUSES = ["DRAFT", "OPEN", "IN_PROCESS", "DECISION_LOCK", "CLOSED", "ARCHIVED"] as const;
export const ROUND_STATUSES = ["DRAFT", "PUBLISHED", "ACTIVE", "FROZEN", "FINALIZED", "ARCHIVED"] as const;

// Display state. The database applies the same release rule to reads.
export function roundScoresReleased(status: string) {
  return status === "FROZEN" || status === "FINALIZED" || status === "ARCHIVED";
}

export type TransitionHints = readonly TransitionRow[] | null | undefined;

export function parseTransitionRows(value: unknown): TransitionRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows: TransitionRow[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    const machine = row.machine;
    // The table also holds the screening machine, which only the database reads.
    if (machine === "screening_round") continue;
    if (machine !== "cycle" && machine !== "round" && machine !== "application") return null;
    if (typeof row.from_state !== "string" || typeof row.to_state !== "string" || typeof row.capability !== "string") return null;
    if (row.readiness_check !== null && row.readiness_check !== undefined && typeof row.readiness_check !== "string") return null;
    rows.push({ machine, from: row.from_state, to: row.to_state, capability: row.capability, readinessCheck: row.readiness_check ?? null });
  }
  return rows.length ? rows : null;
}

/** Without hints, list cycle and round statuses. Manual application moves need hints. */
export function nextStates(hints: TransitionHints, machine: Machine, from: string): string[] {
  if (!hints && machine === "application") return [];
  if (!hints) return (machine === "cycle" ? CYCLE_STATUSES : ROUND_STATUSES).filter((status) => status !== from);
  return hints.filter((row) => row.machine === machine && row.from === from).map((row) => row.to);
}

/** True for a listed move or no-op. Cycle and round checks allow a server attempt without hints. */
export function canTransition(hints: TransitionHints, machine: Machine, from: string, to: string): boolean {
  if (from === to) return true;
  if (!hints) return machine !== "application";
  return hints.some((row) => row.machine === machine && row.from === from && row.to === to);
}

export type TransitionBlocker = {
  code: string;
  message: string;
  severity: "blocker" | "warning";
  overridable: boolean;
  fix: string | null;
  fixId: string | null;
  count: number | null;
};

export type Readiness = {
  from: string;
  to: string | null;
  legal: boolean;
  ready: boolean;
  canOverride: boolean;
  capability: string | null;
  blockers: TransitionBlocker[];
};

export function parseBlockers(value: unknown): TransitionBlocker[] | null {
  if (!Array.isArray(value)) return null;
  const blockers: TransitionBlocker[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const item = entry as Record<string, unknown>;
    if (typeof item.code !== "string" || typeof item.message !== "string") return null;
    if (item.severity !== "blocker" && item.severity !== "warning") return null;
    blockers.push({
      code: item.code,
      message: item.message,
      severity: item.severity,
      overridable: item.overridable === true,
      fix: typeof item.fix === "string" ? item.fix : null,
      fixId: typeof item.fixId === "string" ? item.fixId : null,
      count: typeof item.count === "number" ? item.count : null,
    });
  }
  return blockers;
}

/** Parses the jsonb from cycle_readiness / round_readiness. Null when malformed. */
export function parseReadiness(value: unknown): Readiness | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const blockers = parseBlockers(raw.blockers);
  if (!blockers || typeof raw.from !== "string" || typeof raw.legal !== "boolean" || typeof raw.ready !== "boolean") return null;
  return {
    from: raw.from,
    to: typeof raw.to === "string" ? raw.to : null,
    legal: raw.legal,
    ready: raw.ready,
    canOverride: raw.canOverride === true,
    capability: typeof raw.capability === "string" ? raw.capability : null,
    blockers,
  };
}

/** Blockers that stop the move (warnings are shown but never stop it). */
export function stoppingBlockers(blockers: readonly TransitionBlocker[]) {
  return blockers.filter((blocker) => blocker.severity === "blocker");
}

/**
 * Where a blocker is fixed. The database names a stable `fix` key and the page maps it
 * to a route, so the SQL never learns about URLs.
 */
export function blockerHref(blocker: Pick<TransitionBlocker, "fix" | "fixId">, cycleId: string): string | null {
  switch (blocker.fix) {
    case "settings.window":
    case "settings.questions":
    case "settings.status":
      return withWorkspaceCycle("/admin/settings", cycleId);
    case "rounds":
      return withWorkspaceCycle("/admin/rounds", cycleId);
    case "round.coverage":
      return blocker.fixId ? `/admin/rounds/${encodeURIComponent(blocker.fixId)}` : withWorkspaceCycle("/admin/rounds", cycleId);
    case "people":
      return withWorkspaceCycle("/admin/people", cycleId);
    case "records.export":
      return withWorkspaceCycle("/admin/records", cycleId);
    default:
      return null;
  }
}
