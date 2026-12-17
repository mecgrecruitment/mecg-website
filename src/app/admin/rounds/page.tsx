import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { Metadata } from "next";
import { roundStaffingSummary } from "./coverage";
import { REQUIRED_GROUP_CASE_EVALUATORS } from "../group-case-coverage";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import StatusPill from "@/components/status-pill";
import { formatEasternDateTime } from "@/lib/date-time";
import { cycleStatusLabel, roundStatusLabel, statusLabel } from "@/lib/labels";

export const metadata: Metadata = { title: "Interviews" };

const roundColumns = "lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_minmax(0,0.95fr)_7rem]";
const formsNote = "Forms may include partial observations. Check the round’s Results for qualifying evidence.";

function roundKindLabel(kind: string) {
  if (kind === "SPEED_DATING") return "Speed Dating";
  if (kind === "GROUP_CASE") return "Group interview";
  if (kind === "APPLICATION_SCREEN") return "Application review";
  return statusLabel(kind);
}

export default async function RoundsPage() {
  const user = await requireAdmin();
  const cycleId = await selectWorkspaceCycle(user.memberships, "RECRUITMENT_OPERATIONS");
  if (!cycleId || !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS")) redirect("/admin");
  const canExport = hasPermission(user.memberships, cycleId, "EXPORT");
  const supabase = await createClient();
  const [cycleResult, roundsResult, appsResult, assignmentsResult, eventsResult] = await Promise.all([
    supabase.from("rush_cycles").select("id,name,status").eq("id", cycleId).single(),
    supabase.from("rounds").select("id,name,kind,status,weight").eq("cycle_id", cycleId).order("name"),
    supabase.from("applications").select("id,status").eq("cycle_id", cycleId).neq("status", "DRAFT"),
    supabase
      .from("evaluation_assignments")
      .select("id,round_id,application_id,status,rounds!inner(cycle_id)")
      .eq("rounds.cycle_id", cycleId),
    supabase.from("events").select("id,name,status,starts_at,ends_at,location,event_slots(capacity,slot_rsvps(id))").eq("cycle_id", cycleId).order("starts_at"),
  ]);
  for (const result of [cycleResult, roundsResult, appsResult, assignmentsResult, eventsResult]) if (result.error) throw result.error;
  const cycle = cycleResult.data;
  if (!cycle) redirect("/admin");

  const activeApplications = (appsResult.data ?? []).filter((application) =>
    !["WITHDRAWN", "REJECTED", "WAITLISTED", "OFFERED"].includes(application.status));
  const rounds = roundsResult.data ?? [];
  const interviewRounds = rounds.filter((round) => round.kind !== "APPLICATION_SCREEN");
  const screeningRounds = rounds.filter((round) => round.kind === "APPLICATION_SCREEN");

  const events = eventsResult.data ?? [];
  const now = new Date().getTime();
  const pastEvents: typeof events = [];
  const currentEvents: typeof events = [];
  for (const event of events) {
    const cutoff = event.status === "PUBLISHED" ? event.ends_at ?? event.starts_at : event.starts_at;
    (Date.parse(cutoff) < now ? pastEvents : currentEvents).push(event);
  }
  pastEvents.reverse();
  const inactiveEvents = currentEvents.filter((event) => event.status === "CLOSED" || event.status === "CANCELLED");
  const scheduledEvents = currentEvents.filter((event) => event.status !== "CLOSED" && event.status !== "CANCELLED");
  const inProgressEvents = scheduledEvents.filter((event) => Date.parse(event.starts_at) < now);
  const upcomingEvents = scheduledEvents.filter((event) => Date.parse(event.starts_at) >= now);

  function renderEvents(items: typeof events) {
    return (
      <ul className="divide-y divide-line">
        {items.map((event) => {
          const capacity = event.event_slots.reduce((sum, slot) => sum + slot.capacity, 0);
          const reservations = event.event_slots.reduce((sum, slot) => sum + slot.slot_rsvps.length, 0);
          return (
            <li key={event.id}>
              <Link href={withWorkspaceCycle(`/admin/events/${event.id}`, cycleId)} className="group flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3 py-4 hover:bg-wash">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-semibold text-mecg-navy group-hover:text-mecg-blue">{event.name}</h4>
                    <StatusPill tone={event.status === "PUBLISHED" ? "navy" : "neutral"}>{statusLabel(event.status)}</StatusPill>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    <time dateTime={event.starts_at}>{formatEasternDateTime(event.starts_at)}</time>
                    {event.location && ` · ${event.location}`}
                    {event.event_slots.length > 0 && <> · <span className="tabular">{reservations} of {capacity} booked</span></>}
                  </p>
                </div>
                <span className="text-sm font-semibold text-mecg-blue">View event →</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <main className="workspace-stack mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)} · ${activeApplications.length} active applicants`}
        title="Interviews"
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/rounds" />

      <section aria-labelledby="interview-rounds">
        <h2 id="interview-rounds" className="text-xl font-semibold tracking-heading text-mecg-navy">Interview rounds</h2>

        {interviewRounds.length > 0 && (
          <div className="mt-4 border-y border-line">
            <div aria-hidden="true" className={`hidden items-start gap-4 border-b border-line px-3 py-3 text-sm font-semibold text-mecg-navy lg:grid ${roundColumns}`}>
              <p>Round</p>
              <p>Assigned coverage</p>
              <p>Submitted forms <span className="mt-1 block text-xs font-normal leading-5 text-muted">{formsNote}</span></p>
            </div>
            <ul className="divide-y divide-line">
              {interviewRounds.map((round) => {
                const staffing = roundStaffingSummary({
                  roundKind: round.kind,
                  applications: appsResult.data ?? [],
                  assignments: (assignmentsResult.data ?? []).filter((assignment) => assignment.round_id === round.id),
                });
                const staffingGap = staffing.cohortSize - staffing.staffedTwice;
                const needsAttention = round.status === "ACTIVE" && staffingGap > 0;

                return (
                  <li key={round.id}>
                    <Link
                      href={withWorkspaceCycle(`/admin/rounds/${round.id}`, cycleId)}
                      className={`group grid grid-cols-2 items-start gap-4 px-3 py-4 hover:bg-wash ${roundColumns}`}
                    >
                      <div className="col-span-2 min-w-0 lg:col-span-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-mecg-navy group-hover:text-mecg-blue">{round.name}</h3>
                          <StatusPill tone={round.status === "ACTIVE" ? "navy" : "neutral"}>{roundStatusLabel(round.status)}</StatusPill>
                        </div>
                        <p className="mt-1 text-xs text-muted">{roundKindLabel(round.kind)} · weight {round.weight}</p>
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold text-muted lg:sr-only">Assigned coverage</p>
                        <p className={`text-sm font-semibold ${needsAttention ? "text-mecg-orange-ink" : "text-mecg-navy"}`}>
                          {staffing.cohortSize === 0 ? "No applicants in this round"
                            : staffingGap === 0 ? "All applicants have coverage"
                            : <><span className="tabular">{staffingGap}</span> {staffingGap === 1 ? "applicant needs" : "applicants need"} evaluator assignments</>}
                        </p>
                        {staffing.cohortSize > 0 && (
                          <p className="mt-1 text-xs text-muted">
                            <span className="tabular">{staffing.staffedTwice} of {staffing.cohortSize}</span> have {REQUIRED_GROUP_CASE_EVALUATORS}+ assigned
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold text-muted lg:sr-only">Submitted forms</p>
                        <p className="text-sm font-semibold text-mecg-navy">
                          {staffing.assignedForms > 0
                            ? <><span className="tabular">{staffing.submittedForms} of {staffing.assignedForms}</span> submitted</>
                            : "No forms assigned"}
                        </p>
                        {staffing.submittedForms > 0 && <p className="mt-1 text-xs leading-5 text-muted lg:sr-only">{formsNote}</p>}
                      </div>
                      <span className="col-span-2 text-sm font-semibold text-mecg-blue lg:col-span-1 lg:justify-self-end">View round →</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {screeningRounds.length > 0 && (
          <ul className="mt-3 divide-y divide-line border-b border-line">
            {screeningRounds.map((round) => (
              <li key={round.id}>
                <Link href={withWorkspaceCycle("/admin/screening", cycleId)} className="group flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3 py-4 hover:bg-wash">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-mecg-navy group-hover:text-mecg-blue">{round.name}</h3>
                      <StatusPill tone={round.status === "ACTIVE" ? "navy" : "neutral"}>{roundStatusLabel(round.status)}</StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-muted">Weight {round.weight}</p>
                  </div>
                  <span className="text-sm font-semibold text-mecg-blue">Go to application review →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {!rounds.length && <p className="mt-3 text-sm text-muted">No interview rounds are configured for this cycle.</p>}
      </section>

      <section aria-labelledby="recruitment-events">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recruitment-events" className="text-xl font-semibold tracking-heading text-mecg-navy">Recruitment events</h2>
          <div className="flex flex-wrap gap-2">
            {canExport && <a href={`/api/admin/export?cycleId=${cycleId}`} className="button-secondary text-sm">Export attendance</a>}
            <Link href={withWorkspaceCycle("/admin/events/new", cycleId)} className="button-primary text-sm">Add events</Link>
          </div>
        </div>

        <div className="mt-4 border-y border-line">
          {inProgressEvents.length > 0 && (
            <div className="border-b border-line">
              <h3 className="px-3 pt-3 text-sm font-semibold text-mecg-navy">In progress</h3>
              {renderEvents(inProgressEvents)}
            </div>
          )}
          {upcomingEvents.length ? (
            <>
              <h3 className="px-3 pt-3 text-sm font-semibold text-mecg-navy">Upcoming events</h3>
              {renderEvents(upcomingEvents)}
            </>
          ) : <p className="px-3 py-4 text-sm text-muted">No upcoming events</p>}
          {pastEvents.length > 0 && (
            <details className="border-t border-line">
              <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-mecg-navy">Past events <span className="tabular font-normal text-muted">· {pastEvents.length}</span></summary>
              {renderEvents(pastEvents)}
            </details>
          )}
          {inactiveEvents.length > 0 && (
            <details className="border-t border-line">
              <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-mecg-navy">Closed or cancelled events <span className="tabular font-normal text-muted">· {inactiveEvents.length}</span></summary>
              {renderEvents(inactiveEvents)}
            </details>
          )}
        </div>
      </section>
    </main>
  );
}
