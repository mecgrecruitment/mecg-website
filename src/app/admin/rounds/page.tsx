import "../recruitment-room.css";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { Metadata } from "next";
import { recruitmentAgenda } from "../recruitment-agenda";
import { roundStaffingSummary } from "./coverage";
import { REQUIRED_GROUP_CASE_EVALUATORS } from "../group-case-coverage";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import WorkspaceRefresh from "@/components/workspace-refresh";
import { optionalWorkspaceRead, readWorkspaceRows, reportWorkspaceReadError } from "@/lib/workspace-read";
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
    optionalWorkspaceRead(cycleId, "round_applicants", readWorkspaceRows((after, size) => {
      const query = supabase.from("applications").select("id,status").eq("cycle_id", cycleId)
        .neq("status", "DRAFT").order("id").limit(size);
      return after ? query.gt("id", after) : query;
    })),
    optionalWorkspaceRead(cycleId, "round_assignments", readWorkspaceRows((after, size) => {
      const query = supabase.from("evaluation_assignments").select("id,round_id,application_id,status,rounds!inner(cycle_id)")
        .eq("rounds.cycle_id", cycleId).order("id").limit(size);
      return after ? query.gt("id", after) : query;
    })),
    supabase.from("events").select("id,name,status,starts_at,ends_at,location,event_slots(capacity,slot_rsvps(id))").eq("cycle_id", cycleId).order("starts_at").order("id"),
  ]);
  if (cycleResult.error) throw cycleResult.error;
  if (roundsResult.error) reportWorkspaceReadError(roundsResult.error, cycleId, "interviews");
  if (eventsResult.error) reportWorkspaceReadError(eventsResult.error, cycleId, "interview_events");
  const cycle = cycleResult.data;
  if (!cycle) redirect("/admin");

  const activeApplications = appsResult?.filter((application) =>
    !["WITHDRAWN", "REJECTED", "WAITLISTED", "OFFERED"].includes(application.status));
  const assignmentsByRound = new Map<string, NonNullable<typeof assignmentsResult>>();
  for (const assignment of assignmentsResult ?? []) {
    const rows = assignmentsByRound.get(assignment.round_id) ?? [];
    rows.push(assignment);
    assignmentsByRound.set(assignment.round_id, rows);
  }
  const rounds = roundsResult.data ?? [];
  const interviewRounds = rounds.filter((round) => round.kind !== "APPLICATION_SCREEN");
  const screeningRounds = rounds.filter((round) => round.kind === "APPLICATION_SCREEN");

  const { past: pastEvents, inactive: inactiveEvents, live: inProgressEvents, upcoming: upcomingEvents, drafts } =
    recruitmentAgenda(eventsResult.data ?? [], new Date());

  function renderEvents(items: typeof upcomingEvents) {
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
    <main className="workspace-stack interview-overview mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}${activeApplications ? ` · ${activeApplications.length} active applicants` : ""}`}
        action={<WorkspaceRefresh />}
        title="Interviews"
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/rounds" />

      <section className="workspace-panel" aria-labelledby="interview-rounds">
        <h2 id="interview-rounds" className="text-xl font-semibold tracking-heading text-mecg-navy">Interview rounds</h2>

        {roundsResult.error && <p role="alert" className="message-warning">Couldn’t load the rounds. Refresh to check interviews.</p>}
        {(!appsResult || !assignmentsResult) && <p role="alert" className="message-warning">Staffing counts are unavailable. Refresh before assigning more evaluators.</p>}
        {interviewRounds.length > 0 && (
          <div className="interview-coverage mt-4 border-y border-line" aria-describedby="round-forms-note">
            <div aria-hidden="true" className={`hidden items-start gap-4 border-b border-line px-3 py-3 text-sm font-semibold text-mecg-navy lg:grid ${roundColumns}`}>
              <p>Round</p>
              <p>Assigned coverage</p>
              <p>Submitted forms</p>
            </div>
            <ul className="divide-y divide-line">
              {interviewRounds.map((round) => {
                const staffing = appsResult && assignmentsResult ? roundStaffingSummary({
                  roundKind: round.kind,
                  applications: appsResult,
                  assignments: assignmentsByRound.get(round.id) ?? [],
                }) : null;
                const staffingGap = staffing ? staffing.cohortSize - staffing.staffedTwice : 0;
                const needsAttention = round.status === "ACTIVE" && staffingGap > 0;

                return (
                  <li key={round.id}>
                    <Link
                      href={withWorkspaceCycle(`/admin/rounds/${round.id}`, cycleId)}
                      className={`interview-row group grid grid-cols-2 items-start gap-4 px-3 py-4 hover:bg-wash ${roundColumns}`}
                    >
                      <div className="col-span-2 min-w-0 lg:col-span-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-mecg-navy group-hover:text-mecg-blue">{round.name}</h3>
                          <StatusPill tone={round.status === "ACTIVE" ? "navy" : "neutral"}>{roundStatusLabel(round.status)}</StatusPill>
                        </div>
                        <p className="mt-1 text-sm text-muted">
                          {roundKindLabel(round.kind) !== round.name && roundKindLabel(round.kind) + " · "}Weight {round.weight}
                        </p>
                      </div>
                      {staffing ? <>
                      <div>
                        <p className="mb-1 text-sm font-semibold text-muted lg:sr-only">Assigned coverage</p>
                        <p className={`text-sm font-semibold ${needsAttention ? "text-mecg-orange-ink" : "text-mecg-navy"}`}>
                          {staffing.cohortSize === 0 ? "No applicants in this round"
                            : staffingGap === 0 ? "All applicants have coverage"
                            : <><span className="tabular">{staffingGap}</span> {staffingGap === 1 ? "applicant needs" : "applicants need"} evaluator assignments</>}
                        </p>
                        {staffing.cohortSize > 0 && (
                          <p className="mt-1 text-sm text-muted">
                            <span className="tabular">{staffing.staffedTwice} of {staffing.cohortSize}</span> have {REQUIRED_GROUP_CASE_EVALUATORS}+ assigned
                          </p>
                        )}
                        {staffing.cohortSize > 0 && <progress aria-hidden="true" value={staffing.staffedTwice} max={staffing.cohortSize} />}
                      </div>
                      <div>
                        <p className="mb-1 text-sm font-semibold text-muted lg:sr-only">Submitted forms</p>
                        <p className="text-sm font-semibold text-mecg-navy">
                          {staffing.assignedForms > 0
                            ? <><span className="tabular">{staffing.submittedForms} of {staffing.assignedForms}</span> submitted</>
                            : "No forms assigned"}
                        </p>
                        {staffing.assignedForms > 0 && <progress aria-hidden="true" value={staffing.submittedForms} max={staffing.assignedForms} />}
                      </div>
                      </> : <p className="col-span-2 text-sm text-muted">Coverage unavailable</p>}
                      <span className="col-span-2 text-sm font-semibold text-mecg-blue lg:col-span-1 lg:justify-self-end">View round →</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p id="round-forms-note" className="interview-forms-note">{formsNote}</p>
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
        {!roundsResult.error && !rounds.length && <p className="mt-3 text-sm text-muted">No interview rounds are configured for this cycle.</p>}
      </section>

      <section className="workspace-panel" aria-labelledby="recruitment-events">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recruitment-events" className="text-xl font-semibold tracking-heading text-mecg-navy">Recruitment events</h2>
          <div className="flex flex-wrap gap-2">
            {canExport && <a href={`/api/admin/export?cycleId=${encodeURIComponent(cycleId)}`} className="button-secondary text-sm">Export attendance</a>}
            <Link href={withWorkspaceCycle("/admin/events/new", cycleId)} className="button-primary text-sm">Add events</Link>
          </div>
        </div>

        {eventsResult.error ? <p role="alert" className="message-warning">Couldn’t load the event schedule. Refresh to check bookings.</p> :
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
          {drafts.length > 0 && (
            <details className="border-t border-line">
              <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-mecg-navy">Draft events · {drafts.length}</summary>
              {renderEvents(drafts)}
            </details>
          )}
          {inactiveEvents.length > 0 && (
            <details className="border-t border-line">
              <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-mecg-navy">Closed or cancelled events <span className="tabular font-normal text-muted">· {inactiveEvents.length}</span></summary>
              {renderEvents(inactiveEvents)}
            </details>
          )}
        </div>}
      </section>
    </main>
  );
}
