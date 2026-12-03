// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Link from "next/link";
import { formatRecruitmentEventTime } from "@/lib/public-recruitment";
import { rushCalendarLinks } from "@/lib/ics";
import { SITE_URL } from "@/lib/seo";
import { mapsUrl, type NextRushEvent } from "@/lib/rush-week";
import EventCountdown from "./event-countdown";

// Rush-week mode: shown on home only while a public event is ahead, so it appears and disappears
// with the Board's published schedule and needs no manual switch.
export default function RushNext({ next }: { next: NextRushEvent }) {
  const { event, happeningNow, today, laterToday } = next;
  const label = happeningNow ? "Happening now" : today ? "Today" : "Next rush event";
  return (
    <section className="rush-next" aria-labelledby="rush-next-title" data-today={today || happeningNow ? "true" : undefined}>
      <div className="rush-next-inner">
        <p className="rush-next-label"><span aria-hidden="true" className="rush-next-dot" />{label}{laterToday ? ` · ${laterToday} more today` : ""}</p>
        <h2 id="rush-next-title" className="rush-display">{event.name}</h2>
        <p className="rush-next-when">
          {formatRecruitmentEventTime(event.startsAt, event.endsAt)}
          {!happeningNow ? <><span aria-hidden="true"> · </span><EventCountdown startsAt={event.startsAt} /></> : null}
        </p>
        <p className="rush-next-where">{event.location ?? "Location shared closer to the event"}</p>
        <div className="rush-next-actions">
          {event.location ? <a href={mapsUrl(event.location)} target="_blank" rel="noreferrer" className="rush-button">Get directions <span className="sr-only">(opens Google Maps in a new tab)</span></a> : null}
          <a href={`/api/events/${event.id}/ics`} className="rush-button rush-button-ghost">Add to calendar</a>
          <a href={rushCalendarLinks(SITE_URL).webcal} className="rush-link">Subscribe to all rush dates</a>
          <Link href="/join#rush-dates" className="rush-link">All rush dates</Link>
        </div>
      </div>
    </section>
  );
}
