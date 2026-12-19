import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { parseBlockers, type Machine, type TransitionBlocker } from "@/lib/transitions";

// Browser side of the `cycle.transition` / `round.transition` commands.
//
// One user action gets one Idempotency-Key. Keep it until the action ends: a retry
// after a lost response then replays the stored result instead of moving twice, and a
// refused command leaves no receipt so the same key can be retried after the fix.

export type TransitionOutcome =
  | { kind: "done"; changed: boolean; status: string }
  | { kind: "rejected"; status: number; message: string; blockers: TransitionBlocker[]; canOverride: boolean }
  | { kind: "conflict"; message: string; currentStatus: string | null }
  | { kind: "unknown" };

export type TransitionRequest = {
  machine: Machine;
  id: string;
  to: string;
  expectedStatus: string;
  key: string;
  overrideReason?: string;
};

export function newActionKey(): string {
  return globalThis.crypto.randomUUID();
}

export function transitionRequestFor(request: TransitionRequest): { url: string; init: RequestInit } {
  const idField = request.machine === "cycle" ? { cycleId: request.id } : { roundId: request.id };
  const reason = request.overrideReason?.trim();
  return {
    url: `/api/cmd/${request.machine}.transition`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": request.key },
      body: JSON.stringify({ ...idField, to: request.to, expectedStatus: request.expectedStatus, ...(reason ? { overrideReason: reason } : {}) }),
    },
  };
}

export function interpretTransitionResponse(status: number, body: unknown): TransitionOutcome {
  const record = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (status >= 200 && status < 300 && record?.ok === true) {
    const result = record.result && typeof record.result === "object" ? (record.result as Record<string, unknown>) : {};
    return { kind: "done", changed: result.changed !== false, status: typeof result.status === "string" ? result.status : "" };
  }
  const message = typeof record?.error === "string" && record.error ? record.error : "That change was not allowed.";
  if (status >= 200 && status < 300) return { kind: "unknown" };
  if (status === 409) {
    const snapshot = record?.snapshot && typeof record.snapshot === "object" ? (record.snapshot as Record<string, unknown>) : null;
    return { kind: "conflict", message, currentStatus: typeof snapshot?.status === "string" ? snapshot.status : null };
  }
  if (status >= 400 && status < 500 && status !== 408) {
    const detail = record?.detail && typeof record.detail === "object" ? (record.detail as Record<string, unknown>) : null;
    return { kind: "rejected", status, message, blockers: parseBlockers(detail?.blockers) ?? [], canOverride: detail?.canOverride === true };
  }
  // A timeout or server error can follow a committed transaction.
  return { kind: "unknown" };
}

export async function requestTransition(
  request: TransitionRequest,
  timeoutMs = 10_000,
  fetcher: typeof fetch = authorizedFetch,
): Promise<TransitionOutcome> {
  const { url, init } = transitionRequestFor(request);
  try {
    const { response, body } = await fetchJsonWithTimeout(url, init, timeoutMs, fetcher);
    return interpretTransitionResponse(response.status, body);
  } catch {
    return { kind: "unknown" };
  }
}
