import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";

export type ScheduleAction = "CANCEL_RSVP" | "RESCHEDULE_RSVP" | "CANCEL_BUDDY" | "RESCHEDULE_BUDDY";

export type ApplicantChange =
  | { path: "/api/applicant/rsvp" | "/api/applicant/buddy"; data: { slotId: string } }
  | { path: "/applicant/schedule"; data: { action: ScheduleAction; currentSlotId: string; nextSlotId?: string } }
  | { path: "/api/applicant/offer"; data: { applicationId: string; accept: boolean } }
  | { path: "/api/applicant/withdraw"; data: { applicationId: string } }
  | { path: "/api/applicant/survey"; data: { applicationId: string; score: number; note: string } };

export async function requestApplicantChange(change: ApplicantChange, fetcher: typeof fetch = authorizedFetch) {
  try {
    const { response, body } = await fetchJsonWithTimeout(change.path, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change.data),
    }, 15_000, fetcher);
    if (response.status === 200 && body && typeof body === "object" && "ok" in body && body.ok === true) {
      return { kind: "saved" } as const;
    }
    if ([400, 401, 403, 404, 409, 413, 422, 429].includes(response.status)) {
      const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error : "The change was declined. Check the details and try again.";
      return { kind: "declined", message } as const;
    }
  } catch {
    // Reload the server record before another attempt. A lost response is
    // possible after an irreversible withdrawal or offer decision.
  }
  return { kind: "unknown" } as const;
}
