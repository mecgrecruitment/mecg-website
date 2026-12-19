import type { createClient } from "@/lib/supabase/server";
import { statusLabel } from "@/lib/labels";
import type { Json } from "@/lib/supabase/database.types";

type Activity = { id: string; at: string; actorId: string | null; label: string };
type AuditRow = {
  id: string | number;
  actor_id: string | null;
  action: string;
  resource: string;
  resource_id: string;
  created_at: string;
};
type EventRow = {
  id: number;
  actor_id: string | null;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  occurred_at: string;
  data: Json;
};

const eventTypes = new Map([
  ["applicant.added", { auditAction: "APPLICATION_ADDED", label: "Applicant added" }],
  ["application.submitted", { auditAction: "APPLICATION_SUBMITTED", label: "Application submitted" }],
  ["application.status_set", { auditAction: "APPLICATION_STATUS_CHANGED", label: "Application status changed" }],
  ["decision.recorded", { auditAction: "DECISION_CREATED", label: "Decision recorded", once: true }],
  ["decision.approved", { auditAction: "DECISION_APPROVED", label: "Decision approved" }],
  ["decision.locked", { auditAction: "DECISION_LOCKED", label: "Decision locked" }],
  ["decision.released", { auditAction: "DECISION_RELEASED", label: "Decision released", once: true }],
  ["offer.accepted", { auditAction: "OFFER_RESPONSE", label: "Offer response recorded" }],
  ["offer.declined", { auditAction: "OFFER_RESPONSE", label: "Offer response recorded" }],
  ["hash.ballot_open", { auditAction: "HASH_BALLOT_OPENED", label: "Hash ballot opened" }],
  ["hash.ballot_seal", { auditAction: "HASH_BALLOT_SEALED", label: "Hash ballot sealed" }],
  ["hash.ballot_reveal", { auditAction: "HASH_BALLOT_REVEALED", label: "Hash ballot revealed" }],
]);

const auditColumns = "id,actor_id,action,resource,resource_id,created_at";
const eventColumns = "id,actor_id,event_type,aggregate_type,aggregate_id,occurred_at,data";

function activityKey(resource: string, id: string, action: string, actor: string | null) {
  return JSON.stringify([resource.toLowerCase(), id, action, actor]);
}

export function mergeDossierActivity(audit: readonly AuditRow[], events: readonly EventRow[], canSeeDecisions: boolean): Activity[] {
  const legacy = audit.filter((row) => canSeeDecisions || !/^(DECISION|OFFER|HASH)_/.test(row.action));
  const legacyKeys = new Set(legacy.map((row) => activityKey(row.resource, row.resource_id, row.action, row.actor_id)));
  const replaced = new Set<string>();

  const commandEntries = events.flatMap((event): Activity[] => {
    if (!canSeeDecisions && /^(decision|offer|hash)\./.test(event.event_type)) return [];
    const kind = eventTypes.get(event.event_type);
    if (!kind) return [];
    if (event.event_type === "application.status_set" && event.data && typeof event.data === "object"
      && !Array.isArray(event.data) && event.data.from === event.data.to) return [];
    const key = activityKey(event.aggregate_type, event.aggregate_id, kind.auditAction, event.actor_id);
    // Decision creation and release each happen once per decision. Recurring
    // actions still use their audit rows where visible, so we retain the exact
    // history and never have to pair events by approximate timestamps.
    if (kind.once) replaced.add(key);
    else if (legacyKeys.has(key)) return [];
    return [{ id: `event:${event.id}`, at: event.occurred_at, actorId: event.actor_id, label: kind.label }];
  });

  return [...legacy.flatMap((row): Activity[] => {
    const key = activityKey(row.resource, row.resource_id, row.action, row.actor_id);
    if (replaced.has(key)) return [];
    return [{ id: `audit:${row.id}`, at: row.created_at, actorId: row.actor_id, label: statusLabel(row.action) }];
  }), ...commandEntries];
}

export async function loadDossierActivity(supabase: Awaited<ReturnType<typeof createClient>>, {
  cycleId, applicationId, decisionIds, canSeeDecisions,
}: {
  cycleId: string;
  applicationId: string;
  decisionIds: readonly string[];
  canSeeDecisions: boolean;
}) {
  const empty = { data: [], error: null };
  const [applicationAudit, decisionAudit, applicationEvents, decisionEvents] = await Promise.all([
    supabase.from("audit_events").select(auditColumns).eq("cycle_id", cycleId)
      .eq("resource", "Application").eq("resource_id", applicationId),
    canSeeDecisions && decisionIds.length
      ? supabase.from("audit_events").select(auditColumns).eq("cycle_id", cycleId)
        .eq("resource", "Decision").in("resource_id", decisionIds)
      : empty,
    supabase.from("event_log").select(eventColumns).eq("cycle_id", cycleId)
      .eq("aggregate_type", "application").eq("aggregate_id", applicationId),
    canSeeDecisions && decisionIds.length
      ? supabase.from("event_log").select(eventColumns).eq("cycle_id", cycleId)
        .eq("aggregate_type", "decision").in("aggregate_id", decisionIds)
      : empty,
  ]);
  const errors = [applicationAudit, decisionAudit, applicationEvents, decisionEvents].flatMap(({ error }) => error ? [error.code] : []);
  if (errors.length) console.error("dossier activity lookup failed", errors);
  return {
    entries: mergeDossierActivity(
      [...(applicationAudit.data ?? []), ...(decisionAudit.data ?? [])],
      [...(applicationEvents.data ?? []), ...(decisionEvents.data ?? [])],
      canSeeDecisions,
    ),
    unavailable: errors.length > 0,
  };
}
