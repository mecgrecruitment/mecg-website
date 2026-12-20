import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { isSettingsReceipt } from "@/lib/cycle-settings";
import type { IntakeQuestion } from "./questions";

export type CycleChange = { expectedRevision: string } & (
  | { action: "SET_CYCLE_STATUS"; status: string }
  | { action: "SET_CYCLE_WINDOW"; opensAt: string; closesAt: string }
  | { action: "SET_APPLICATION_QUESTIONS"; questions: IntakeQuestion[] });

export function validCycleReceipt(value: unknown, cycleId: string, change: CycleChange): value is { revision: string } {
  return isSettingsReceipt(value, cycleId, change.action, change.expectedRevision,
    change.action === "SET_CYCLE_STATUS" ? change.status : undefined) && "ok" in value && value.ok === true;
}

export async function requestCycleChange(cycleId: string, change: CycleChange) {
  try {
    const { response, body } = await fetchJsonWithTimeout("/api/admin/rush", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cycleId, ...change }),
    }, 15_000, authorizedFetch);
    if (response.ok && validCycleReceipt(body, cycleId, change)) return { kind: "saved", revision: body.revision } as const;
    if ([400, 401, 403, 404, 409, 413].includes(response.status)) {
      const reason = body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error : "The change was declined. Refresh to check the latest settings.";
      if (response.status === 409) return { kind: "stale", reason } as const;
      return { kind: "rejected", reason } as const;
    }
  } catch {
    // A lost response may follow a committed write. Do not replay it.
  }
  return { kind: "unknown", reason: "Couldn’t confirm the change. Copy any unsaved edits, then reload the saved settings before trying again." } as const;
}
