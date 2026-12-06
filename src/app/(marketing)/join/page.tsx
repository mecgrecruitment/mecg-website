// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA, SITE_URL } from "@/lib/seo";
import { rushCalendarLinks } from "@/lib/ics";
import ApplicationCountdown from "@/components/application-countdown";
import MemberPlacements from "@/components/member-placements";
import RushCloser from "@/components/rush/rush-closer";
import { EVALUATION_TRAITS, JOIN_FAQS, JOIN_REASONS, MEMBER_EXPECTATIONS, PREPARATION_NOTES, RECRUITMENT_STEPS } from "@/lib/join-content";
import {
  applicationCycleStatus,
  fetchPublicRecruitment,
  formatRecruitmentEventTime,
  isBeforeApplicationOpen,
  recruitmentAction,
} from "@/lib/public-recruitment";
import { isTodayInAnnArbor } from "@/lib/rush-week";
import { isRushEventOver, rushDateParts } from "@/lib/rush-dates";
import RushEventList from "@/components/rush/rush-event-list";
import RushWhyOpener from "@/components/rush/rush-why-opener";
import RushWhyPanels from "@/components/rush/rush-why-panels";
import InterestForm from "./interest-form";
import CoffeeChatForm from "./coffee-chat-form";
import { coffeeChatsAvailable } from "@/lib/coffee-chats";

// This page reads one public RPC and no session, so it is served from the
// ISR cache instead of rendering cold on every visit. The Supabase client is
// built here rather than via lib/supabase/server so it never touches
// cookies(), which is the only thing that was forcing dynamic rendering.
// One minute, not five: the cached copy states whether applications are open,
// so a longer window leaves the page contradicting /apply after the cycle flips.
export const revalidate = 60;

export const metadata: Metadata = MARKETING_METADATA.join;

// The opener opens on the sharpest group photo; the two office visits sit at half width in their panels,
// and "Learn across majors" is a type panel so no photo repeats on the page.
const WHY_OPENER_PHOTO = { src: "/mecg/community-formal-group.jpeg", alt: "MECG members from different majors dressed up for a club formal" };
// The opener and panels run their own motion, so their headings opt out of the page-wide ink fill (data-ink="done").
const REASON_PHOTOS: ({ src: string; alt: string; position?: string } | null)[] = [
  { src: "/mecg/rush/office-visit-capital-one.jpg", alt: "MECG members on an office visit at Capital One" },
  { src: "/mecg/rush/laptop-session.jpg", alt: "Two MECG members in club hoodies at a work session with a laptop", position: "center 24%" },
  null,
];

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function JoinPage() {
  const [recruitment, coffeeChats] = await Promise.all([fetchPublicRecruitment(), coffeeChatsAvailable()]);
  const unavailable = recruitment.kind === "unavailable";
  const events = recruitment.events ?? [];
  const calendar = rushCalendarLinks(SITE_URL);
  const nextEventId = events.find(event => !isRushEventOver(event.startsAt, event.endsAt))?.id ?? null;
  // Finished events fold into one line under the list, so the schedule opens on what's next.
  // When every event is over, the rows stay so the cycle's schedule is still readable.
  const pastEvents = nextEventId ? events.filter(event => isRushEventOver(event.startsAt, event.endsAt)) : [];
  const listedEvents = nextEventId ? events.filter(event => !isRushEventOver(event.startsAt, event.endsAt)) : events;
  const status = recruitment.cycle ? applicationCycleStatus(recruitment.cycle) : null;
  const showInterestForm = !unavailable && recruitment.cycle !== null && status?.isOpen !== true;
  const action = unavailable ? { href: "/apply", label: "Check Application Availability" } : !recruitment.cycle ? { href: "mailto:mecg-board@umich.edu", label: "Ask About Recruitment" } : recruitmentAction(recruitment.cycle, {
    inactiveHref: "#recruitment-updates",
    inactiveLabel: "Get Recruitment Updates",
  });
  // Only before the window opens. Keyed off isOpen !== true, this countdown also
  // rendered after closes_at, under an "Applications are closed" heading.
  const upcomingCycle = recruitment.cycle && isBeforeApplicationOpen(recruitment.cycle) ? recruitment.cycle : null;
  const statusLine = unavailable ? "Availability is unconfirmed." : status ? (status.detail.startsWith("Applications") ? status.detail : `${status.label}. ${status.detail}`) : "No recruitment cycle is currently published.";

  return (
    <main id="main-content" data-rush className="identity-join">
      <section className="rush-hero" aria-labelledby="join-title">
        <Image src="/mecg/chapter-presentation-2026.jpeg" alt="MECG members in suits standing in front of the MECG presentation slides" fill preload sizes="100vw" />
        <div className="rush-hero-copy">
          <h1 id="join-title" className="rush-display"><span>Join</span>{" "}<span className="rush-hot">MECG.</span></h1>
          <div className="rush-reel-side">
            <p>All majors. No consulting experience needed.</p>
            <Link href={action.href} className="rush-button">{action.label} <Arrow /></Link>
            <p className="rush-hero-status" role="status">{statusLine}{unavailable ? <> <a href="#rush-dates">View status</a>.</> : null}</p>
          </div>
        </div>
      </section>

      <section id="rush-dates" className="rush-dates" aria-labelledby="dates-title">
        <div className="rush-dates-head">
          <h2 id="dates-title" className="rush-display">Rush dates</h2>
          {recruitment.cycle?.name ? <p className="rush-cycle"><strong>{recruitment.cycle.name}</strong>{events.length > 0 ? <span>All times Eastern</span> : null}</p> : null}
        </div>
        {upcomingCycle?.opensAt ? <div className="rush-countdown"><ApplicationCountdown opensAt={upcomingCycle.opensAt} /></div> : null}
        {unavailable ? (
          <div className="rush-empty">
            <p>We couldn’t load this cycle’s dates.</p>
            <div className="rush-row"><a href="/join" className="rush-link">Reload dates</a><a href="mailto:mecg-board@umich.edu" className="rush-link">Email the Board (mecg-board@umich.edu)</a></div>
          </div>
        ) : events.length === 0 ? (
          <p className="rush-empty">{recruitment.cycle ? "Dates go up here as soon as the Board sets them." : "No recruitment cycle is published yet."} {showInterestForm ? "Leave your email below and we’ll send them." : "Email mecg-board@umich.edu with questions."}</p>
        ) : (
          <RushEventList>
            {listedEvents.map(event => {
              const when = rushDateParts(event.startsAt, event.endsAt);
              const over = isRushEventOver(event.startsAt, event.endsAt);
              const today = !over && isTodayInAnnArbor(event.startsAt);
              const next = event.id === nextEventId;
              return (
                <li key={event.id} className="rush-event" data-state={over ? "over" : next ? "next" : undefined}>
                  <p className="rush-event-date">
                    <time dateTime={event.startsAt} aria-hidden="true">
                      <span className="rush-event-day">{when.day}</span>
                      <span className="rush-event-month">{when.month}</span>
                      <span className="rush-event-weekday">{when.weekday}</span>
                    </time>
                    <span className="sr-only">{formatRecruitmentEventTime(event.startsAt, event.endsAt)}</span>
                  </p>
                  <div className="rush-event-body">
                    {today ? <p className="rush-event-tag">Today</p> : next ? <p className="rush-event-tag">Next up</p> : over ? <p className="rush-event-tag rush-event-tag-over">Done</p> : null}
                    <h3>{event.name}</h3>
                    <p className="rush-event-meta">
                      <span aria-hidden="true">{when.time}</span>
                      <span className="rush-event-place">{event.location ?? "Location shared closer to the event"}</span>
                    </p>
                  </div>
                  {over ? null : (
                    <a href={`/api/events/${event.id}/ics`} className="rush-event-add">
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5" /></svg>
                      <span>Add<span className="sr-only"> {event.name}</span> to calendar</span>
                    </a>
                  )}
                </li>
              );
            })}
          </RushEventList>
        )}
        {pastEvents.length > 0 ? (
          <p className="rush-past">Earlier this cycle: {pastEvents.map(event => { const when = rushDateParts(event.startsAt, event.endsAt); return `${event.name}, ${when.month} ${when.day}`; }).join(" · ")}</p>
        ) : null}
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
            <h3 className="rush-display">Get recruitment updates</h3>
            <InterestForm />
          </div>
        ) : null}
      </section>

      <section id="membership" className="rush-why" aria-labelledby="why-title">
        <RushWhyOpener>
          <div className="rush-why-stage">
            <div className="rush-why-iris">
              <Image src={WHY_OPENER_PHOTO.src} alt={WHY_OPENER_PHOTO.alt} fill sizes="100vw" />
            </div>
            <h2 id="why-title" className="rush-display" data-ink="done"><span className="rush-why-word">Why</span>{" "}<span className="rush-why-word">join?</span></h2>
          </div>
        </RushWhyOpener>
        <RushWhyPanels>
          {JOIN_REASONS.map((reason, i) => {
            const photo = REASON_PHOTOS[i];
            return (
              <li key={reason.title} className="rush-why-panel" data-kind={photo ? "photo" : "type"}>
                {photo ? <div className="rush-why-photo"><Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 900px) 100vw, 50vw" style={photo.position ? { objectPosition: photo.position } : undefined} /></div> : null}
                <div className="rush-why-copy">
                  <span className="rush-why-number" aria-hidden="true">{reason.number}</span>
                  <h3 className="rush-display" data-ink="done">{reason.title}</h3>
                  <p>{reason.copy}</p>
                </div>
              </li>
            );
          })}
        </RushWhyPanels>
      </section>

      <section id="how-we-evaluate" className="rush-rounds" aria-labelledby="evaluation-title">
        <div className="rush-rounds-copy">
          <div className="rush-rounds-pin">
            <h2 id="evaluation-title" className="rush-display">How rush works</h2>
            <p>No frameworks to memorize. We look at how you think and how you work with people.</p>
          </div>
        </div>
        <ol>
          {RECRUITMENT_STEPS.map(step => (
            <li key={step.number}>
              <span aria-hidden="true">{Number(step.number)}</span>
              <div><h3>{step.title}</h3><small>{step.eyebrow}</small><p>{step.copy}</p></div>
            </li>
          ))}
        </ol>
        <div className="rush-traits">
          <h3 className="rush-display">What we look for</h3>
          <dl>{EVALUATION_TRAITS.map(([title, copy]) => <div key={title}><dt>{title}</dt><dd>{copy}</dd></div>)}</dl>
        </div>
      </section>

      {/* A full-width photo break between how rush works and what to prepare. */}
      <figure className="rush-band" aria-label="MECG members on a Chicago trek">
        <Image src="/mecg/chicago-community-2026.jpeg" alt="MECG members taking a group selfie on the Chicago Riverwalk" fill sizes="100vw" />
        <figcaption>Chicago trek</figcaption>
      </figure>

      <section id="prepare" className="rush-prepare" aria-labelledby="prepare-title">
        <h2 id="prepare-title" className="rush-display">Before you apply</h2>
        <div>
          <h3>Have your materials ready</h3>
          <p>A resume as a PDF (up to 10 MB) and your written responses. You can save a draft before submitting.</p>
          <ul>{PREPARATION_NOTES.map(note => <li key={note}>{note}</li>)}</ul>
        </div>
        <div>
          <h3>Your part once you’re in</h3>
          <dl>{MEMBER_EXPECTATIONS.map(expectation => <div key={expectation.title}><dt>{expectation.title}</dt><dd>{expectation.copy}</dd></div>)}</dl>
        </div>
      </section>

      <MemberPlacements />

      {recruitment.cycle && coffeeChats ? (
        <section id="coffee-chat" className="rush-chat" aria-labelledby="chat-title">
          <div className="rush-chat-photo">
            <Image src="/mecg/rush/ann-arbor-friends.jpg" alt="MECG members out together in Ann Arbor" fill sizes="(max-width: 900px) 100vw, 40vw" />
          </div>
          <div className="rush-chat-copy">
            <h2 id="chat-title" className="rush-display">Coffee chat <span className="rush-hot">before you apply.</span></h2>
            <p>Ask a member anything about MECG over twenty minutes and a coffee. We match you with someone, ideally in your major, and they email you to set a time.</p>
            <CoffeeChatForm />
          </div>
        </section>
      ) : null}

      <section className="rush-faq" aria-labelledby="faq-title">
        <div>
          <h2 id="faq-title" className="rush-display">Questions</h2>
          <Link href={action.href} className="rush-button rush-button-ink">{action.label} <Arrow /></Link>
        </div>
        <div className="rush-faq-list">
          {JOIN_FAQS.map(([question, answer]) => (
            <details key={question}>
              <summary><span>{question}</span><span aria-hidden="true">+</span></summary>
              <p>{answer}{question === "How do I prepare?" ? <> <Link href="#how-we-evaluate" className="rush-link">See our evaluation criteria</Link></> : null}</p>
            </details>
          ))}
        </div>
      </section>

      <RushCloser status={statusLine} action={action} secondary={{ href: "/team", label: "Meet the club" }} />
    </main>
  );
}
