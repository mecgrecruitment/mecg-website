// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA } from "@/lib/seo";
import MemberPlacements from "@/components/member-placements";
import BoardRoll from "@/components/rush/board-roll";
import RushCloser from "@/components/rush/rush-closer";
import { BOARD, FOUNDERS, FOUNDERS_MESSAGE, STATS } from "@/lib/site-content";
import "./team.css";

export const metadata: Metadata = MARKETING_METADATA.team;

const MEMBERS = STATS.find((stat) => stat.label === "Members")?.value;

export default function TeamPage() {
  return (
    <main id="main-content" data-rush className="identity-team">
      <section className="roll" aria-labelledby="team-title">
        <h1 id="team-title" className="rush-display">Meet the club<span className="rush-stop">.</span></h1>
        <div className="roll-lede">
          <p>{MEMBERS} members from all majors, run by a board of {BOARD.length} students.</p>
        </div>
        <div id="the-board" className="roll-board">
          <div className="roll-board-head">
            <h2 className="rush-display">2027 Board</h2>
            <Link href="/contact" className="rush-link">Contact the board</Link>
          </div>
          <BoardRoll />
        </div>
      </section>

      {/* The rest of the club, between the board and its history. */}
      <div className="team-diptych">
        <figure><Image src="/mecg/rush/retreat-house.jpg" alt="A group of MECG members arm in arm beside a staircase in a retreat house" fill sizes="(max-width: 640px) 100vw, 58vw" style={{ objectPosition: "50% 58%" }} /></figure>
        <figure><Image src="/mecg/formal-group-2026.jpeg" alt="MECG members together at the 2026 club formal" fill sizes="(max-width: 640px) 100vw, 60vw" style={{ objectPosition: "42% 48%", filter: "brightness(1.18)" }} /></figure>
      </div>

      <section className="team-story" aria-labelledby="founders-title">
        <figure className="team-story-photo">
          <Image src={FOUNDERS.photo} alt={FOUNDERS.photoAlt} fill sizes="(max-width: 960px) 100vw, 42vw" />
          <figcaption>{FOUNDERS.names}, Founders</figcaption>
        </figure>
        <div className="team-story-copy">
          <h2 id="founders-title" className="rush-display">How MECG started</h2>
          {FOUNDERS_MESSAGE ? (
            <blockquote><p>{FOUNDERS_MESSAGE.text}</p><footer>{FOUNDERS_MESSAGE.signedBy}</footer></blockquote>
          ) : null}
          {FOUNDERS.story.map(paragraph => <p key={paragraph.slice(0, 24)}>{paragraph}</p>)}
        </div>
      </section>

      <MemberPlacements />

      <RushCloser status="Rush dates, the rounds, and how to apply are all on the Join page." action={{ href: "/join", label: "How To Join" }} secondary={{ href: "/contact", label: "Contact the board" }} />
    </main>
  );
}
