import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { applicationStatusLabel } from "@/lib/labels";
import type { PipelineStatus } from "@/lib/workflow";
import { moveApplicationRequest } from "./pipeline-kanban";
import { advancementReceipt } from "./pipeline-selection";

type Move = {
  cycleId: string;
  applicationId: string;
  expectedStatus: PipelineStatus;
  status: PipelineStatus;
};

export async function requestPipelineMove(move: Move, fetcher: typeof fetch = authorizedFetch) {
  const { cycleId, applicationId, status, expectedStatus } = move;
  const payload = moveApplicationRequest(cycleId, applicationId, status, expectedStatus);
  try {
    const { response, body } = await fetchJsonWithTimeout("/api/admin/rush", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }, 15_000, fetcher);
    if (response.ok && body && typeof body === "object" && !Array.isArray(body)) {
      if (payload.action === "ADVANCE_SPEED_DATING") {
        const assignment = advancementReceipt(body, 1);
        if (assignment) {
          const count = assignment.newAssignments;
          return { kind: "saved", message: `Moved to Speed Dating. Created ${count} new assignment${count === 1 ? "" : "s"}.` } as const;
        }
      } else {
        const receipt = body as Record<string, unknown>;
        if (receipt.ok === true && receipt.action === payload.action && receipt.cycleId === cycleId
          && receipt.applicationId === applicationId && receipt.previousStatus === expectedStatus && receipt.status === status) {
          return { kind: "saved", message: `Moved to ${applicationStatusLabel(status)}.` } as const;
        }
      }
    }
    if ([400, 401, 403, 404, 409, 413, 422, 429].includes(response.status)) {
      const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error : "Couldn’t move the application. Check the current stage.";
      return { kind: "declined", message } as const;
    }
  } catch {
    // A disconnected response can follow a committed move. Never replay.
  }
  return { kind: "unknown", message: "The move couldn’t be confirmed. Reload to check the saved stage before moving this applicant again." } as const;
}
