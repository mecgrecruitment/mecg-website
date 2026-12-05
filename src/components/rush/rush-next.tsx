// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Link from "next/link";
import { applicationCycleStatus, formatRecruitmentEventTime, isBeforeApplicationOpen, type PublicRecruitment } from "@/lib/public-recruitment";
import { rushCalendarLinks } from "@/lib/ics";
import { SITE_URL } from "@/lib/seo";
import { mapsUrl, type NextRushEvent } from "@/lib/rush-week";
import EventCountdown from "./event-countdown";

const EVENT_DETAILS: Readonly<Record<string, string | undefined>> = {
  MASS_MEETING: "Learn what members work on, how rush works, and what to expect when you apply.",
  MIXER: "Meet current members and ask about projects, the club, and the application process.",
  OFFICE_HOURS: "Bring questions about the club or the application process.",
};

function noEventStatus(recruitment: PublicRecruitment, now: number) {
  if (recruitment.kind === "unavailable") {
    return { title: "Rush updates", detail: "The current schedule couldn’t be loaded.", href: "/join#rush-dates", action: "Check rush dates" };
  }
  if (!recruitment.cycle) {
    return { title: "Rush updates", detail: "No recruitment cycle is published yet.", href: "mailto:mecg-board@umich.edu", action: "Ask about recruitment" };
  }
  const status = applicationCycleStatus(recruitment.cycle, now);
  if (status.isOpen) {
    return { title: status.label, detail: recruitment.cycle.closesAt ? status.detail : "See how the application works and start when you’re ready.", href: "/apply", action: "Apply now" };
  }
  return {
    title: "Rush updates",
    detail: isBeforeApplicationOpen(recruitment.cycle, now) ? status.detail : "Get an email when new dates are announced.",
    href: "/join#recruitment-updates",
    action: "Join the interest list",
  };
}

export default function RushNext({ next, recruitment, now }: { next: NextRushEvent | null; recruitment: PublicRecruitment; now: number }) {
  if (!next) {
    const status = noEventStatus(recruitment, now);
    return (
      <section className="rush-next" aria-labelledby="rush-next-title">
        <div className="rush-next-inner">
          <div><h2 id="rush-next-title">{status.title}</h2><p>{status.detail}</p></div>
          <Link href={status.href} className="rush-link">{status.action}</Link>
        </div>
      </section>
    );
  }

  const { event, happeningNow, today, laterToday } = next;
  const label = happeningNow ? "Happening now" : today ? "Today" : "Next rush event";
  return (
    <section className="rush-next" aria-labelledby="rush-next-title" data-today={today || happeningNow ? "true" : undefined}>
      <div className="rush-next-inner">
        <div>
          <p className="rush-next-label"><span aria-hidden="true" className="rush-next-dot" />{label}{laterToday ? ` · ${laterToday} more today` : ""}</p>
          <h2 id="rush-next-title">{event.name}</h2>
          <p>{formatRecruitmentEventTime(event.startsAt, event.endsAt)}{event.location ? ` · ${event.location}` : " · Location to be announced"}</p>
        </div>
        <div className="rush-next-actions">
          <a href={`/api/events/${event.id}/ics`} className="rush-link">Add to calendar</a>
          {event.location ? <a href={mapsUrl(event.location)} target="_blank" rel="noreferrer" className="rush-link">Get directions <span className="sr-only">(opens Google Maps in a new tab)</span></a> : null}
        </div>
        <details className="rush-disclosure">
          <summary>What to expect</summary>
          <p>{EVENT_DETAILS[event.kind] ?? "Check the rush schedule for the other events and application dates."}</p>
          {!happeningNow ? <p><EventCountdown startsAt={event.startsAt} /></p> : null}
          <div className="rush-next-actions">
            <Link href="/join#rush-dates" className="rush-link">All rush dates</Link>
            <a href={rushCalendarLinks(SITE_URL).webcal} className="rush-link">Subscribe to rush dates</a>
          </div>
        </details>
      </div>
    </section>
  );
}
