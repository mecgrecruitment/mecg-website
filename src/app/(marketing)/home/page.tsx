// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import RushReel, { type ReelFrame } from "@/components/rush/rush-reel";
import PhotoTable, { type SparePrint, type TablePhoto } from "@/components/rush/photo-table";
import { marketingMetadata } from "@/lib/seo";
import { fetchPublicRecruitment, recruitmentAction } from "@/lib/public-recruitment";
import { nextRushEvent } from "@/lib/rush-week";
import RushNext from "@/components/rush/rush-next";
import { PAST_PROJECTS, STATS } from "@/lib/site-content";
import { RECRUITMENT_STEPS } from "@/lib/join-content";

export const revalidate = 60;
export const metadata: Metadata = marketingMetadata({
  title: "Michigan Engineering Consulting Group",
  description: "Welcome to MECG, Michigan's student consulting club: real clients, every major, no experience needed. See how rush works.",
  path: "/home",
});

const REEL: [ReelFrame, ...ReelFrame[]] = [
  { src: "/mecg/rush/chicago-trek-bean.jpg", alt: "MECG members in suits in front of the Bean in Chicago", title: "Chicago Trek", detail: "The Bean, in suits" },
  { src: "/mecg/rush/office-visit-mckinsey.jpg", alt: "MECG members on an office visit at McKinsey & Company", title: "Office Visit", detail: "McKinsey & Company" },
  { src: "/mecg/rush/chicago-river.jpg", alt: "A group selfie of members on the Chicago River", title: "Chicago Trek", detail: "On the river, after" },
];

const TABLE: TablePhoto[] = [
  { src: "/mecg/rush/gameday.jpg", alt: "Members together at a gameday tailgate", caption: "Gameday", x: 0.44, y: 0.08, r: -5, w: 300 },
  { src: "/mecg/rush/halloween.jpg", alt: "Members in Halloween costumes, one holding a Mona Lisa frame", caption: "Halloween", tall: true, x: 0.72, y: 0.04, r: 5, w: 230 },
  { src: "/mecg/rush/chapter-dinner.jpg", alt: "The club at a long dinner table", caption: "Club Dinner", x: 0.56, y: 0.42, r: -2, w: 320 },
  { src: "/mecg/rush/ann-arbor-friends.jpg", alt: "Three members on a street in Ann Arbor", caption: "Ann Arbor", tall: true, x: 0.84, y: 0.4, r: 7, w: 210 },
  { src: "/mecg/rush/night-out.jpg", alt: "A group of members smiling for a selfie", caption: "Night Out", x: 0.36, y: 0.6, r: 6, w: 260 },
  { src: "/mecg/rush/gameday-jerseys.jpg", alt: "Members in Michigan jerseys on gameday", caption: "Maize And Blue", x: 0.7, y: 0.7, r: -7, w: 270 },
];

// Real club photos not used elsewhere on home, dealt into the table on each visit.
const SPARES: SparePrint[] = [
  { src: "/mecg/community-green-day.jpeg", alt: "Five members in green on a street in Ann Arbor", caption: "St. Patrick's Day" },
  { src: "/mecg/community-maize-day.jpeg", alt: "Two members in Michigan jerseys outside", caption: "Jersey Day" },
  { src: "/mecg/community-formal-pair.jpeg", alt: "Two members in Michigan scarves on the field after the national championship", caption: "National Champs", tall: true },
];

const STEP_PHOTOS = [
  { src: "/mecg/rush/laptop-session.jpg", alt: "Two members working together at a laptop" },
  { src: "/mecg/rush/chicago-trek-overhead.jpg", alt: "The club in suits looking up at the camera in downtown Chicago" },
  { src: "/mecg/rush/gameday-group.jpg", alt: "A big group of members outdoors" },
  { src: "/mecg/rush/board-intro-2026.jpg", alt: "The 2026 board standing in front of a presentation" },
];

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function HomePage() {
  const recruitment = await fetchPublicRecruitment();
  const next = nextRushEvent(recruitment.events ?? []);
  const studentAction = recruitmentAction(recruitment.cycle, { inactiveHref: "/join", inactiveLabel: "How Rush Works" });
  return (
    <main id="main-content" data-rush>
      <RushReel frames={REEL}>
        <h1 id="rush-title" className="rush-display"><span>Welcome</span>{" "}<span>to <span className="rush-hot">MECG.</span></span></h1>
        <div className="rush-reel-side">
          <p>Michigan’s student consulting club. Real Clients, every major, no experience needed.</p>
          <Link href={studentAction.href} className="rush-button">{studentAction.label} <Arrow /></Link>
        </div>
      </RushReel>

      {next ? <RushNext next={next} /> : null}

      <section className="rush-work" aria-labelledby="rush-work-title">
        <div className="rush-work-card">
          <h2 id="rush-work-title" className="rush-display">Then you do real work.</h2>
          <p>A team of 6-8 students answer one client’s question over the semester.</p>
          <dl className="rush-facts">{STATS.filter(stat => stat.label !== "Founded").map(stat => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}</dl>
        </div>
        <div className="rush-clients">
          <h3>Recent clients</h3>
          <ul>{PAST_PROJECTS.slice(0, 6).map(client => <li key={client.name}><span className="rush-client-logo"><Image src={client.logo} alt="" fill sizes="44px" className="object-contain p-1" /></span>{client.name}</li>)}</ul>
        </div>
      </section>

      <PhotoTable photos={TABLE} spares={SPARES}>
        <h2 id="rush-table-title" className="rush-display">Come meet us.</h2>
        <p className="rush-hint">Pick up a photo and throw it.</p>
      </PhotoTable>

      <section className="rush-steps" aria-labelledby="rush-steps-title">
        <div className="rush-steps-head">
          <h2 id="rush-steps-title" className="rush-display">How Rush Works</h2>
          <Link href={studentAction.href} className="rush-button rush-button-ink">{studentAction.href === "/apply" ? "Apply now" : "Everything about joining"} <Arrow /></Link>
        </div>
        <ol>
          {RECRUITMENT_STEPS.map((step, i) => (
            <li key={step.title} className="rush-step">
              <div className="rush-step-photo"><Image src={STEP_PHOTOS[i].src} alt={STEP_PHOTOS[i].alt} fill sizes="(max-width: 900px) 50vw, 25vw" /></div>
              <h3>{step.number === "02" ? "Meet Our Members" : step.title}</h3>
              <small>{step.eyebrow}</small>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
