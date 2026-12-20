import Link from "@/components/workspace-link";
import { formatEasternDateTime } from "@/lib/date-time";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { eventStatusLabel } from "@/lib/labels";
import type { DashboardData } from "./recruitment-dashboard-data";
import RushEvaluationQueue from "./rush-evaluation-queue";

type Event = NonNullable<DashboardData["agenda"]>["live"][number];

export default function RecruitmentActivity({ cycleId, agenda, summary, canOperate }: {
  cycleId: string;
  agenda: DashboardData["agenda"];
  summary: DashboardData["summary"];
  canOperate: boolean;
}) {
  function eventRow(event: Event, prominent = false) {
    const checkins = event.checkins?.[0]?.count;
    return <article key={event.id} className="recruitment-event">
      {canOperate
        ? <Link href={withWorkspaceCycle("/admin/events/" + encodeURIComponent(event.id), cycleId)}>{event.name}</Link>
        : <strong>{event.name}</strong>}
      <p><time dateTime={event.starts_at}>{formatEasternDateTime(event.starts_at)}</time></p>
      {prominent && event.location && <p>{event.location}</p>}
      {event.status === "PUBLISHED" ? <p>
        {typeof checkins === "number" ? checkins + " checked in" : "Check-ins unavailable"}
        {summary && event.id === summary.nextEventId && summary.nextEventCapacity > 0 &&
          <> · {summary.nextEventRsvps}/{summary.nextEventCapacity} RSVPs</>}
      </p> : <p>{eventStatusLabel(event.status)}</p>}
    </article>;
  }
  function eventGroup(label: string, events: Event[]) {
    return events.length > 0 && <details className="recruitment-disclosure">
      <summary>{label} · {events.length}</summary>
      {events.map((event) => eventRow(event))}
    </details>;
  }

  return <section className="recruitment-activity" aria-labelledby="cycle-activity-title" id="cycle-activity" tabIndex={-1}>
    <h2 id="cycle-activity-title" className="recruitment-activity-title">Cycle activity</h2>
    {agenda?.live.length ? <section>
      <h3>In progress</h3>
      {agenda.live.map((event) => eventRow(event, true))}
    </section> : null}
    <section aria-labelledby="next-event-title">
      <h3 id="next-event-title">Next event</h3>
      {agenda ? <>
        {agenda.upcoming[0] ? eventRow(agenda.upcoming[0], true) : <p className="recruitment-quiet">No upcoming events scheduled.</p>}
        {eventGroup("Later events", agenda.upcoming.slice(1))}
        {eventGroup("Past events", agenda.past)}
        {canOperate && eventGroup("Draft events", agenda.drafts)}
        {eventGroup("Closed or cancelled", agenda.inactive)}
      </> : <p role="alert" className="recruitment-quiet">Schedule unavailable. Refresh to check event times.</p>}
      {canOperate && <Link className="recruitment-schedule" href={withWorkspaceCycle("/admin/events/new", cycleId)}>Schedule event</Link>}
    </section>
    {summary ? <RushEvaluationQueue rounds={summary.roundProgress} cycleId={cycleId} canOperate={canOperate} />
      : <section><h3>Evaluations</h3><p role="alert" className="recruitment-quiet">Progress unavailable. Refresh to check assignments.</p></section>}
    <a className="recruitment-return" href="#applicants">Go to applicants</a>
  </section>;
}
