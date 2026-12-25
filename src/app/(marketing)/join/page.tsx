// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { MARKETING_METADATA, SITE_URL } from "@/lib/seo";
import { rushCalendarLinks } from "@/lib/ics";
import ApplicationCountdown from "@/components/application-countdown";
import RushCloser from "@/components/rush/rush-closer";
import RushLineup from "@/components/rush/rush-lineup";
import LookFor from "@/components/rush/look-for";
import { EVALUATION_TRAITS, JOIN_FAQS, JOIN_REASONS, MEMBER_EXPECTATIONS, PREPARATION_NOTES, RECRUITMENT_STEPS } from "@/lib/join-content";
import {
  applicationCycleStatus,
  fetchPublicRecruitment,
  formatRecruitmentEventTime,
  isBeforeApplicationOpen,
  recruitmentAction,
} from "@/lib/public-recruitment";
import { isTodayInAnnArbor } from "@/lib/rush-week";
import { rushDateParts } from "@/lib/rush-dates";
import { publicRushSchedule } from "@/lib/public-rush-schedule";
import InterestForm from "./interest-form";

// This page reads one public RPC and no session, so it is served from the
// ISR cache instead of rendering cold on every visit. The Supabase client is
// built here rather than via lib/supabase/server so it never touches
// cookies(), which is the only thing that was forcing dynamic rendering.
// One minute, not five: the cached copy states whether applications are open,
// so a longer window leaves the page contradicting /apply after the cycle flips.
export const revalidate = 60;

export const metadata: Metadata = MARKETING_METADATA.join;

/** A time range that never wraps in the middle: word joiners round the dash, a fixed space before PM. */
function keepTogether(time: string) { return time.replace(/–/g, "\u2060–\u2060").replace(/ /g, "\u00a0"); }

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function JoinPage() {
  const recruitment = await fetchPublicRecruitment();
  const now = new Date();
  const schedule = publicRushSchedule(recruitment, now.getTime());
  const { events } = schedule;
  const announced = schedule.kind === "announced";
  const unavailable = schedule.kind === "unavailable";
  const calendar = rushCalendarLinks(SITE_URL);
  // Past six dates the line gets too crowded, so a longer schedule stays a plain lineup.
  const pinned = events.length > 1 && events.length <= 6;
  const status = recruitment.cycle ? applicationCycleStatus(recruitment.cycle, now.getTime()) : null;
  const showInterestForm = !announced && !unavailable && recruitment.cycle !== null && status?.isOpen !== true;
  const action = announced ? { href: "#rush-dates", label: "See Rush Dates" } : unavailable ? { href: "/apply", label: "Check Application Availability" } : !recruitment.cycle ? { href: "mailto:mecg-board@umich.edu", label: "Ask About Recruitment" } : recruitmentAction(recruitment.cycle, {
    now: now.getTime(),
    inactiveHref: "#recruitment-updates",
    inactiveLabel: "Get Recruitment Updates",
  });
  const upcomingCycle = !announced && recruitment.cycle && isBeforeApplicationOpen(recruitment.cycle, now.getTime()) ? recruitment.cycle : null;
  const nextEvent = announced ? events[0] : undefined;
  const nextWhen = nextEvent ? rushDateParts(nextEvent.startsAt, nextEvent.endsAt) : null;
  const statusLine = nextEvent && nextWhen ? `Next up: ${nextEvent.name}, ${nextWhen.weekday}, ${nextWhen.month} ${nextWhen.day}, ${keepTogether(nextWhen.time)}` : announced ? schedule.name : unavailable ? "Availability is unconfirmed." : status ? (status.detail.startsWith("Applications") ? status.detail : `${status.label}. ${status.detail}`) : "No recruitment cycle is currently published.";

  // The application window of a published cycle, or a plain line that the later dates are still to come.
  const applyWhen = unavailable ? null
    : !announced && status && (status.isOpen || recruitment.cycle?.opensAt || recruitment.cycle?.closesAt || recruitment.cycle?.status === "IN_PROCESS") ? status.detail
    : "Dates for applying, Speed Dating and interviews go up here as soon as the Board sets them.";

  return (
    <main id="main-content" data-rush className="identity-join">
      <section className="rush-hero rush-hero-join" aria-labelledby="join-title">
        <Image src="/mecg/rush/chicago-river.jpg" alt="A group selfie of MECG members by the Chicago River" fill preload sizes="100vw" />
        <div className="rush-hero-copy">
          <h1 id="join-title" className="rush-display">Join <span className="rush-hot">MECG.</span></h1>
          <div className="rush-reel-side">
            <p>All majors. No consulting experience needed.</p>
            <Link href={action.href} className="rush-button">{action.label} <Arrow /></Link>
            <p className="rush-hero-status" role="status">{statusLine}</p>
          </div>
        </div>
      </section>

      <nav className="rush-join-nav" aria-label="On this page">
        <ul>
          <li><a href="#membership">Why Join?</a></li>
          <li><a href="#how-we-evaluate">How Rush Works</a></li>
          <li><a href="#what-we-look-for">What We Look For</a></li>
          <li><a href="#prepare">Before You Apply</a></li>
        </ul>
      </nav>

      <section id="membership" className="rush-why" aria-labelledby="why-title">
        <h2 id="why-title" className="rush-display">Why Join?</h2>
        <ul className="rush-why-reasons">
          {JOIN_REASONS.map(reason => (
            <li key={reason.title}>
              <div className="rush-why-photo"><Image src={reason.photo.src} alt={reason.photo.alt} fill sizes="(max-width: 640px) 100vw, (max-width: 1440px) 32vw, 424px" style={{ objectPosition: reason.photo.position }} /></div>
              <h3 className="rush-display">{reason.title}</h3>
              <p>{reason.copy}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* One route from the first hello to the interview. The live dates sit inside the first step. */}
      <section id="how-we-evaluate" className="rush-path" aria-labelledby="evaluation-title">
        <div className="rush-path-head">
          <h2 id="evaluation-title" className="rush-display">How Rush Works</h2>
          <p>Nothing to memorize. We look at how you think and how you work in a team.</p>
        </div>
        <ol className="rush-route" role="list">
          {RECRUITMENT_STEPS.map((step, index) => (
            <li key={step.number} data-scored={step.eyebrow === "Evaluated Round" ? "" : undefined}>
              <span className="rush-route-number" aria-hidden="true">{Number(step.number)}</span>
              <div className="rush-route-copy"><h3>{step.title}</h3><small>{step.eyebrow}</small><p>{step.copy}</p></div>
              {index === 0 ? (
                <div id="rush-dates" className="rush-dates" data-lineup={events.length > 0 ? (pinned ? "pinned" : "plain") : undefined}>
                  {schedule.name && events.length === 0 ? <p className="rush-cycle"><strong>{schedule.name}</strong></p> : null}
                {unavailable ? (
                  <div className="rush-empty">
                    <p>We couldn’t load this cycle’s dates.</p>
                    <div className="rush-row"><a href="/join" className="rush-link">Reload dates</a><a href="mailto:mecg-board@umich.edu" className="rush-link">Email the Board (mecg-board@umich.edu)</a></div>
                  </div>
                ) : events.length === 0 ? (
                  <p className="rush-empty">{recruitment.cycle ? "Dates go up here as soon as the Board sets them." : "No recruitment cycle is published yet."} {showInterestForm ? "Leave your email below and we’ll send them." : "Email mecg-board@umich.edu with questions."}</p>
                ) : (
                  <RushLineup count={events.length} heading={<p className="rush-cycle"><strong>{schedule.name ?? "Rush Dates"}</strong><span>Eastern Time</span></p>}>
                    {events.map((event, index) => {
                      const when = rushDateParts(event.startsAt, event.endsAt);
                      const today = isTodayInAnnArbor(event.startsAt, now);
                      return (
                        <li key={event.id} className="rush-event" data-current={index === 0 ? "" : undefined} style={{ "--i": index, "--a": index === 0 ? 1 : 0, "--b": index === 0 ? 0 : 1 } as CSSProperties}>
                          <span className="rush-event-day" aria-hidden="true">{when.day}</span>
                          <div className="rush-event-body">
                            <p className="rush-event-when">
                              <time dateTime={event.startsAt} aria-hidden="true">{when.weekday}, {when.month} {when.day}</time>
                              <span className="sr-only">{formatRecruitmentEventTime(event.startsAt, event.endsAt)}</span>
                              {today ? <span className="rush-event-tag">Today</span> : null}
                            </p>
                            <h4>{event.name}</h4>
                            <p className="rush-event-time" aria-hidden="true">{keepTogether(when.time)}</p>
                            <div className="rush-event-more">
                              <p className="rush-event-place">{event.location ?? "Location shared closer to the event"}</p>
                              <a href={`/api/events/${event.id}/ics`} className="rush-event-add">
                                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5" /></svg>
                                <span>Add<span className="sr-only"> {event.name}</span> to calendar</span>
                              </a>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </RushLineup>
                )}
                {!unavailable && events.length > 0 ? (
                  <div className="rush-subscribe">
                    <p>Get every rush event in your calendar. It updates if a date moves.</p>
                    <div className="rush-row">
                      <a href={calendar.webcal} className="rush-button rush-button-ink">Subscribe to rush calendar <Arrow /></a>
                      <a href={calendar.google} target="_blank" rel="noreferrer" className="rush-link">Add to Google Calendar <span className="sr-only">(opens in a new tab)</span></a>
                    </div>
                  </div>
                ) : null}
                {showInterestForm ? (
                  <div id="recruitment-updates" className="rush-interest">
                    <h4 className="rush-display">Get recruitment updates</h4>
                    <InterestForm />
                  </div>
                ) : null}
                </div>
              ) : null}
              {index === 1 && (applyWhen || upcomingCycle?.opensAt) ? (
                <div className="rush-route-when">
                  {upcomingCycle?.opensAt ? <ApplicationCountdown opensAt={upcomingCycle.opensAt} applyHref="/apply" /> : null}
                  {applyWhen ? <p>{applyWhen}</p> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <LookFor traits={EVALUATION_TRAITS} />

      <section id="prepare" className="rush-prepare" aria-labelledby="prepare-title">
        <h2 id="prepare-title" className="rush-display">Before You Apply</h2>
        <div className="rush-prepare-notice">
          <div>
            <h3>Have your materials ready</h3>
            <p>A resume as a PDF (up to 10 MB) and your written responses. You can save a draft before submitting.</p>
            <ul>{PREPARATION_NOTES.map(note => <li key={note}>{note}</li>)}</ul>
          </div>
          <div>
            <h3>Your part once you’re in</h3>
            <dl>{MEMBER_EXPECTATIONS.map(expectation => <div key={expectation.title}><dt>{expectation.title}</dt><dd>{expectation.copy}</dd></div>)}</dl>
          </div>
        </div>
      </section>

      <section className="rush-faq" aria-labelledby="faq-title">
        <div className="rush-faq-side">
          <h2 id="faq-title" className="rush-display">Questions</h2>
          <aside className="rush-faq-card" aria-label="Ask the board">
            <h3>Still unsure?</h3>
            <p>Ask about rush or about joining. The board replies by email.</p>
            <a href="mailto:mecg-board@umich.edu" className="rush-link">mecg-board@umich.edu</a>
          </aside>
        </div>
        <div className="rush-faq-list">
          {JOIN_FAQS.map(([question, answer]) => (
            <details key={question}>
              <summary><span>{question}</span><span aria-hidden="true">+</span></summary>
              <p>{answer}{question === "How do I prepare?" ? <> <Link href="#what-we-look-for" className="rush-link">See our evaluation criteria</Link></> : null}</p>
            </details>
          ))}
        </div>
      </section>

      <RushCloser status={statusLine} action={action} secondary={{ href: "/team", label: "Meet the club" }} photo={{ src: "/mecg/rush/bonfire.jpg", alt: "MECG members gathered around a bonfire under string lights at night", position: "50% 100%" }} />
    </main>
  );
}
