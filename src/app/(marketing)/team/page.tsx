// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA } from "@/lib/seo";
import PageHandoff from "@/components/page-handoff";
import { BOARD, FOUNDERS, FOUNDERS_MESSAGE, STATS } from "@/lib/site-content";

export const metadata: Metadata = MARKETING_METADATA.team;

const MEMBERS = STATS.find((stat) => stat.label === "Members")?.value;

export default function TeamPage() {
  return (
    <main id="main-content" data-rush className="identity-team">
      <section className="rush-hero rush-hero-team" aria-labelledby="team-title">
        <Image src="/mecg/formal-group-2026.jpeg" alt="MECG members together at the 2026 chapter formal" fill preload sizes="100vw" />
        <div className="rush-hero-copy">
          <h1 id="team-title" className="rush-display"><span>Meet the</span>{" "}<span className="rush-hot">club.</span></h1>
          <div className="rush-reel-side">
            <p>{MEMBERS} members from every major, run by a board of {BOARD.length} students.</p>
            <a href="#the-board" className="rush-button">Meet the board <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M6 13l6 6 6-6" /></svg></a>
          </div>
        </div>
      </section>

      <section id="the-board" className="rush-board" aria-labelledby="board-title">
        <div className="rush-board-head">
          <h2 id="board-title" className="rush-display">The 2026 board</h2>
          <Link href="/contact" className="rush-link">Contact the board</Link>
        </div>
        <ul>
          {BOARD.map(({ name, role, src, objectPosition, linkedin }) => (
            <li key={name}>
              <a href={linkedin} target="_blank" rel="noreferrer" aria-label={`${name}, ${role}, on LinkedIn, opens in a new tab`}>
                <span className="rush-portrait"><Image src={src} alt="" fill sizes="(max-width: 640px) 50vw, (max-width: 900px) 33vw, 20vw" style={{ objectPosition: objectPosition ?? "top" }} /></span>
                <b>{name}</b>
                <small>{role}</small>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="rush-founders" aria-labelledby="founders-title">
        <figure className="rush-founders-photo">
          <Image src={FOUNDERS.photo} alt={FOUNDERS.photoAlt} fill sizes="(max-width: 900px) 100vw, 45vw" />
          <figcaption>{FOUNDERS.names}, founders</figcaption>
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

      <PageHandoff label="Your next step" title="Find your place in the chapter." href="/join" action="How to join" />
    </main>
  );
}
