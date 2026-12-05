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

const REASON_PHOTOS = [
  { src: "/mecg/rush/office-visit-capital-one.jpg", alt: "MECG members on an office visit at Capital One" },
  { src: "/mecg/rush/office-visit-keystone.jpg", alt: "MECG members on an office visit at The Keystone Group" },
  { src: "/mecg/community-formal-group.jpeg", alt: "MECG members from different majors dressed up for a club formal" },
];

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function JoinPage() {
  const [recruitment, coffeeChats] = await Promise.all([fetchPublicRecruitment(), coffeeChatsAvailable()]);
  const unavailable = recruitment.kind === "unavailable";
  const events = recruitment.events ?? [];
  const calendar = rushCalendarLinks(SITE_URL);
  const status = recruitment.cycle ? applicationCycleStatus(recruitment.cycle) : null;
  const showInterestForm = !unavailable && recruitment.cycle !== null && status?.isOpen !== true;
  const action = unavailable ? { href: "/apply", label: "Check Application Availability" } : !recruitment.cycle ? { href: "mailto:mecg-board@umich.edu", label: "Ask About Recruitment" } : recruitmentAction(recruitment.cycle, {
    inactiveHref: "#recruitment-updates",
    inactiveLabel: "Get Recruitment Updates",
  });
  // Only before the window opens. Keyed off isOpen !== true, this countdown also
  // rendered after closes_at, under an "Applications are closed" heading.
  const upcomingCycle = recruitment.cycle && isBeforeApplicationOpen(recruitment.cycle) ? recruitment.cycle : null;
  const statusLine = unavailable ? "Availability is unconfirmed." : status ? `${status.label}. ${status.detail}` : "No recruitment cycle is currently published.";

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
          {recruitment.cycle?.name ? <p className="rush-cycle">{recruitment.cycle.name}</p> : null}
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
          <ol className="rush-events">
            {events.map(event => (
              <li key={event.id} className="rush-event recruitment-event">
                {isTodayInAnnArbor(event.startsAt) ? <p className="rush-event-today">Today</p> : null}
                <p className="rush-event-time">{formatRecruitmentEventTime(event.startsAt, event.endsAt)}</p>
                <h3>{event.name}</h3>
                <p className="rush-event-place">{event.location ?? "Location shared closer to the event"}</p>
                <a href={`/api/events/${event.id}/ics`} className="rush-link">Add to calendar</a>
              </li>
            ))}
          </ol>
        )}
        {!unavailable && events.length > 0 ? (
          <p className="rush-subscribe">
            <span>Get every rush event in your calendar, kept up to date.</span>
            <a href={calendar.webcal} className="rush-link">Subscribe</a>
            <a href={calendar.google} target="_blank" rel="noreferrer" className="rush-link">Add to Google Calendar <span className="sr-only">(opens in a new tab)</span></a>
          </p>
        ) : null}
        {showInterestForm ? (
          <div id="recruitment-updates" className="rush-interest">
            <h3 className="rush-display">Get the dates by email</h3>
            <InterestForm />
          </div>
        ) : null}
      </section>

      {/* Why join: the photo on the left holds still while the reasons scroll past; the one in
          the middle of the screen is lit and its photo takes the frame. Phones show each
          reason with its own photo instead. */}
      <section id="membership" className="rush-why rush-focus" aria-labelledby="why-title">
        <div className="rush-focus-stage" aria-hidden="true">
          {REASON_PHOTOS.map((photo, i) => (
            <div key={photo.src} className="rush-focus-photo" data-i={i} data-on={i === 0 ? "" : undefined}>
              <Image src={photo.src} alt="" fill sizes="(max-width: 900px) 1px, 42vw" />
            </div>
          ))}
          <span className="rush-focus-rail">{REASON_PHOTOS.map((photo, i) => <i key={photo.src} data-i={i} data-on={i === 0 ? "" : undefined} />)}</span>
        </div>
        <div className="rush-focus-copy">
          <h2 id="why-title" className="rush-display">Why join?</h2>
          <ol className="rush-focus-list">
            {JOIN_REASONS.map((reason, i) => (
              <li key={reason.title} data-i={i} data-on={i === 0 ? "" : undefined}>
                <div className="rush-why-photo"><Image src={REASON_PHOTOS[i].src} alt={REASON_PHOTOS[i].alt} fill sizes="(max-width: 900px) 100vw, 1px" /></div>
                <h3>{reason.title}</h3>
                <p>{reason.copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="how-we-evaluate" className="rush-rounds" aria-labelledby="evaluation-title">
        <div className="rush-rounds-copy">
          <h2 id="evaluation-title" className="rush-display">How rush works</h2>
          <p>No frameworks to memorize. We look at how you think and how you work with people.</p>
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
