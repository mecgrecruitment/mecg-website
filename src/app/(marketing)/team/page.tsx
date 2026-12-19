// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA } from "@/lib/seo";
import MemberPlacements from "@/components/member-placements";
import RushCloser from "@/components/rush/rush-closer";
import { BOARD, FOUNDERS, FOUNDERS_MESSAGE, STATS } from "@/lib/site-content";

export const metadata: Metadata = MARKETING_METADATA.team;

const MEMBERS = STATS.find((stat) => stat.label === "Members")?.value;

export default function TeamPage() {
  return (
    <main id="main-content" data-rush className="identity-team">
      <section className="rush-hero rush-hero-team" aria-labelledby="team-title">
        <Image src="/mecg/formal-group-2026.jpeg" alt="MECG members together at the 2026 club formal" fill preload sizes="100vw" />
        <div className="rush-hero-copy">
          <h1 id="team-title" className="rush-display"><span>Meet the</span>{" "}<span className="rush-hot">club.</span></h1>
          <div className="rush-reel-side">
            <p>{MEMBERS} members from all majors, run by a board of {BOARD.length} students.</p>
            <a href="#the-board" className="rush-button">Meet The Board <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M6 13l6 6 6-6" /></svg></a>
          </div>
        </div>
      </section>

      <section id="the-board" className="rush-board" aria-labelledby="board-title">
        <div className="rush-board-head">
          <h2 id="board-title" className="rush-display">2027 Board</h2>
          <Link href="/contact?topic=general" className="rush-link">Contact the board</Link>
        </div>
        <ul role="list">
          {BOARD.map(({ name, role, portrait, linkedin }) => (
            <li key={name}>
              <a className="rush-board-profile" href={linkedin} target="_blank" rel="noreferrer">
                <Image
                  className="rush-board-portrait"
                  src={portrait}
                  alt=""
                  width={512}
                  height={512}
                  unoptimized
                />
                <span className="rush-board-caption">
                  <b>{name}</b>
                  <small>{role}</small>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 18 18 6M8 6h10v10" />
                  </svg>
                </span>
                <span className="sr-only"> on LinkedIn, opens in a new tab</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {/* A full-width photo break between the board and the club's history. */}
      <figure className="rush-band" aria-label="MECG members together on a retreat">
        <Image src="/mecg/rush/retreat-house.jpg" alt="A group of MECG members arm in arm beside a staircase in a retreat house" fill sizes="100vw" style={{ objectPosition: "50% 40%" }} />
      </figure>

      <section className="rush-founders" aria-labelledby="founders-title">
        <figure className="rush-founders-photo">
          <Image src={FOUNDERS.photo} alt={FOUNDERS.photoAlt} fill sizes="(max-width: 900px) 100vw, 45vw" />
          <figcaption>{FOUNDERS.names}, Founders</figcaption>
        </figure>
        <div className="rush-founders-copy">
          <p className="rush-kicker">Since 2023</p>
          <h2 id="founders-title" className="rush-display">How MECG <span className="rush-hot">started.</span></h2>
          {FOUNDERS_MESSAGE ? (
            <blockquote><p>{FOUNDERS_MESSAGE.text}</p><footer>{FOUNDERS_MESSAGE.signedBy}</footer></blockquote>
          ) : null}
          {FOUNDERS.story.map(paragraph => <p key={paragraph.slice(0, 24)}>{paragraph}</p>)}
        </div>
      </section>

      <MemberPlacements />

      <RushCloser status="Rush dates, the rounds, and how to apply are all on the Join page." action={{ href: "/join", label: "How To Join" }} secondary={{ href: "/contact?topic=general", label: "Contact the board" }} />
    </main>
  );
}
