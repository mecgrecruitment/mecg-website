import { parseDatabaseDateTime } from "@/lib/date-time";
import type { ApplicantSchedule, ApplicantScheduleState } from "./next-action";

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function timeRange(value: unknown): value is Record<string, unknown> {
  if (!record(value)) return false;
  const start = parseDatabaseDateTime(value.startsAt);
  const end = parseDatabaseDateTime(value.endsAt);
  return Boolean(start && end && end > start);
}

function eventSlot(value: unknown) {
  return timeRange(value) && text(value.eventId) && text(value.eventName);
}

function memberChat(value: unknown) {
  return timeRange(value) && text(value.slotId) && text(value.cycleId);
}

// Keep a missing or damaged schedule distinct from a successful empty lookup.
// In older cohorts a single chat is returned in buddy instead of buddies.
export function readSchedule(value: unknown, failed: boolean): ApplicantScheduleState {
  const unavailable = { kind: "unavailable" } as const;
  if (failed || !record(value)) return unavailable;
  if (!Array.isArray(value.rsvps) || !value.rsvps.every((item: unknown) =>
    record(item) && text(item.slotId) && eventSlot(item) && (item.location == null || typeof item.location === "string"))) return unavailable;
  if (!Array.isArray(value.openSlots) || !value.openSlots.every((item: unknown) =>
    record(item) && text(item.id) && eventSlot(item) && Number.isSafeInteger(item.remaining))) return unavailable;
  if (!Array.isArray(value.openBuddy) || !value.openBuddy.every((item: unknown) =>
    timeRange(item) && text(item.id) && text(item.cycleId))) return unavailable;
  if (value.buddies !== undefined && (!Array.isArray(value.buddies) || !value.buddies.every(memberChat))) return unavailable;
  if (value.buddy != null && !memberChat(value.buddy)) return unavailable;
  const group = value.group;
  if (group != null && (!record(group) || !text(group.name) || (group.prompt != null && typeof group.prompt !== "string"))) return unavailable;
  return { kind: "loaded", plan: value as ApplicantSchedule };
}

export function scheduleForDisplay(plan: ApplicantSchedule, now: number) {
  const booked = plan.rsvps ?? [];
  const chats = plan.buddies ?? (plan.buddy ? [plan.buddy] : []);
  const bookedIds = new Set([...booked, ...chats].map((item) => item.slotId));
  const active = (item: { endsAt: string }) => Date.parse(item.endsAt) > now;
  const available = (item: { startsAt: string; id: string }) => Date.parse(item.startsAt) > now && !bookedIds.has(item.id);
  const previous = [
    ...booked.filter((item) => !active(item)),
    ...chats.filter((item) => !active(item)).map((item) => ({ ...item, eventName: "Member chat" })),
  ].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  return {
    rsvps: booked.filter(active), buddies: chats.filter(active), previous,
    openSlots: (plan.openSlots ?? []).filter((item) => item.remaining > 0 && available(item)),
    openBuddy: (plan.openBuddy ?? []).filter(available),
  };
}

export function confirmedBooking(schedule: ApplicantScheduleState, action: string | undefined, slotId: string | undefined, now: number) {
  if (schedule.kind !== "loaded" || !slotId) return null;
  const { rsvps, buddies } = scheduleForDisplay(schedule.plan, now);
  if (action === "rsvp" && rsvps.some((item) => item.slotId === slotId)) return "Your RSVP is confirmed.";
  if (action === "buddy" && buddies.some((item) => item.slotId === slotId)) return "Your member chat is booked.";
  return null;
}

export function submissionReceipt(value: unknown, applicationId: string) {
  if (!record(value) || value.id !== applicationId || !text(value.status)
    || !["SUBMITTED", "ELIGIBLE", "INVITED", "GROUP_CASE", "IN_PROCESS", "FINAL_REVIEW", "OFFERED", "WAITLISTED", "REJECTED"].includes(value.status)
    || !text(value.submitted_at) || !parseDatabaseDateTime(value.submitted_at)) return null;
  return { id: applicationId, submittedAt: value.submitted_at };
}

type PublicEvent = { id: string; name: string; startsAt: string; location?: string | null };
export function recruitmentDates(value: unknown): PublicEvent[] {
  if (!record(value) || !Array.isArray(value.events)) return [];
  return value.events.filter((item: unknown): item is PublicEvent =>
    record(item) && text(item.id) && text(item.name) && !!parseDatabaseDateTime(item.startsAt)
    && (item.location == null || typeof item.location === "string"))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}
