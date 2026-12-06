// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import RushReel, { type ReelFrame } from "@/components/rush/rush-reel";
import PhotoTable, { type SparePrint, type TablePhoto } from "@/components/rush/photo-table";
import { marketingMetadata } from "@/lib/seo";
import { getFeaturedPublicProject } from "@/lib/projects/public-projects";
import { applicationCycleStatus, fetchPublicRecruitment, recruitmentAction } from "@/lib/public-recruitment";
import { nextRushEvent } from "@/lib/rush-week";
import RushNext from "@/components/rush/rush-next";
import RushStepList from "@/components/rush/rush-step-list";
import RushCloser from "@/components/rush/rush-closer";
import CountUp from "@/components/rush/count-up";
import { PAST_PROJECTS, STATS } from "@/lib/site-content";
import { RECRUITMENT_STEPS } from "@/lib/join-content";

export const revalidate = 60;
export const metadata: Metadata = marketingMetadata({
  title: "Michigan Engineering Consulting Group",
  description: "Welcome to MECG, Michigan's student consulting club: real clients, all majors, no experience needed. See how rush works.",
  path: "/home",
});

const REEL: [ReelFrame, ...ReelFrame[]] = [
  { src: "/mecg/rush/chicago-trek-bean.jpg", alt: "MECG members in suits in front of the Bean in Chicago", title: "Chicago Trek", detail: "The Bean, in suits" },
  { src: "/mecg/rush/office-visit-mckinsey.jpg", alt: "MECG members on an office visit at McKinsey & Company", title: "Office Visit", detail: "McKinsey & Company" },
  { src: "/mecg/rush/chicago-river.jpg", alt: "A group selfie of members on the Chicago River", title: "Chicago Trek", detail: "On the river" },
];

const TABLE: TablePhoto[] = [
  { src: "/mecg/rush/gameday.jpg", alt: "Members together at a gameday tailgate", caption: "Gameday", detail: "A Michigan football tailgate with MECG members.", x: 0.44, y: 0.08, r: -5, w: 300 },
  { src: "/mecg/rush/halloween.jpg", alt: "Members in Halloween costumes, one holding a Mona Lisa frame", caption: "Halloween", detail: "Halloween costumes, including a framed Mona Lisa.", tall: true, x: 0.72, y: 0.04, r: 5, w: 230 },
  { src: "/mecg/rush/chapter-dinner.jpg", alt: "The club at a long dinner table", caption: "Club Dinner", detail: "MECG members get together for dinner outside their project meetings.", x: 0.56, y: 0.42, r: -2, w: 320 },
  { src: "/mecg/rush/ann-arbor-friends.jpg", alt: "Three members on a street in Ann Arbor", caption: "Ann Arbor", detail: "Three friends from the club out in Ann Arbor.", tall: true, x: 0.84, y: 0.4, r: 7, w: 210 },
  { src: "/mecg/rush/night-out.jpg", alt: "A group of members smiling for a selfie", caption: "Out and About", detail: "A group selfie on a night out together.", x: 0.36, y: 0.6, r: 6, w: 260 },
  { src: "/mecg/rush/gameday-jerseys.jpg", alt: "Members in Michigan jerseys on gameday", caption: "Maize And Blue", detail: "Members in their Michigan jerseys on game day.", x: 0.7, y: 0.7, r: -7, w: 270 },
];

// Real club photos not used elsewhere on home, dealt into the table on each visit.
const SPARES: SparePrint[] = [
  { src: "/mecg/community-green-day.jpeg", alt: "Five members in green on a street in Ann Arbor", caption: "St. Patrick's Day", detail: "Members dressed in green for St. Patrick’s Day in Ann Arbor." },
  { src: "/mecg/community-maize-day.jpeg", alt: "Two members in Michigan jerseys outside", caption: "Jersey Day", detail: "Two MECG members in their Michigan jerseys." },
  { src: "/mecg/community-formal-pair.jpeg", alt: "Two members in Michigan scarves on the field after the national championship", caption: "National Champs", detail: "On the field after Michigan’s national championship win.", tall: true },
];

const STEP_PHOTOS = [
  { src: "/mecg/rush/office-visit-keystone.jpg", alt: "MECG members on an office visit at The Keystone Group" },
  { src: "/mecg/rush/chicago-trek-overhead.jpg", alt: "The club in suits looking up at the camera in downtown Chicago" },
  { src: "/mecg/rush/gameday-group.jpg", alt: "A big group of members outdoors" },
  { src: "/mecg/rush/board-intro-2026.jpg", alt: "The 2026 board standing in front of a presentation" },
];

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function HomePage() {
  const [recruitment, project] = await Promise.all([fetchPublicRecruitment(), getFeaturedPublicProject()]);
  const now = new Date();
  const next = nextRushEvent(recruitment.events, now);
  const studentAction = recruitmentAction(recruitment.cycle, { now: now.getTime(), inactiveHref: "/join", inactiveLabel: "How Rush Works" });
  const cycleStatus = recruitment.cycle ? applicationCycleStatus(recruitment.cycle) : null;
  const statusLine = recruitment.kind === "unavailable" ? "Rush dates are on the Join page." : cycleStatus ? (cycleStatus.detail.startsWith("Applications") ? cycleStatus.detail : `${cycleStatus.label}. ${cycleStatus.detail}`) : "Rush dates go up on the Join page as soon as the Board sets them.";
  return (
    <main id="main-content" data-rush>
      <RushReel frames={REEL}>
        <h1 id="rush-title" className="rush-display"><span><span className="rush-line">Welcome</span></span>{" "}<span><span className="rush-line">to <span className="rush-hot">MECG.</span></span></span></h1>
        <div className="rush-reel-side">
          <p>Michigan’s student consulting club. Real clients, all majors, no experience needed.</p>
          <Link href={studentAction.href} className="rush-button">{studentAction.label} <Arrow /></Link>
        </div>
      </RushReel>
      {/* Everything below the hero slides up over the pinned photo. */}
      <div className="rush-cover">

      <RushNext next={next} recruitment={recruitment} now={now.getTime()} />

      <section className="rush-work" aria-labelledby="rush-work-title">
        <div className="rush-work-intro">
          <h2 id="rush-work-title" className="rush-display">Do meaningful work.</h2>
          <p>A team of 6–8 students answers one client’s question over the semester.</p>
          <dl className="rush-facts">{STATS.filter(stat => stat.label !== "Founded").map(stat => <div key={stat.label}><dt>{stat.label}</dt><dd><CountUp value={stat.value} /></dd></div>)}</dl>
        </div>
        <figure className="rush-work-brief">
          {project ? (
            <>
              <p className="rush-work-meta">{[project.clientLabel, project.semester].filter(Boolean).join(" · ") || "Client project"}</p>
              <h3 className="rush-display">{project.title}</h3>
              {project.methods[0] || project.context ? <p>{project.methods[0] || project.context}</p> : null}
              {project.deliverables.length > 0 ? (
                <details className="rush-disclosure">
                  <summary>See what the team delivered</summary>
                  <ul>{project.deliverables.map((item, i) => <li key={i}>{item}</li>)}</ul>
                </details>
              ) : null}
              <figcaption><Link href={`/work/${project.slug}`} className="rush-link">Read the case study <Arrow /></Link></figcaption>
            </>
          ) : (
            <>
              <h3 className="rush-display">A semester at MECG</h3>
              <dl>
                <div><dt>The question</dt><dd>Agree with the client on a decision the team can help them make.</dd></div>
                <div><dt>The research</dt><dd>Interview people, analyze data, or compare options, depending on the project.</dd></div>
                <div><dt>The handoff</dt><dd>Present a recommendation and give the client clear next steps.</dd></div>
              </dl>
              <figcaption><Link href="/work" className="rush-link">Explore client work <Arrow /></Link></figcaption>
            </>
          )}
        </figure>
        <div className="rush-clients">
          <h3>Recent Clients</h3>
          <ul>{PAST_PROJECTS.slice(0, 6).map(client => <li key={client.name}><span className="rush-client-logo"><Image src={client.logo} alt="" fill sizes="44px" className="object-contain p-1" /></span>{client.name}</li>)}</ul>
        </div>
      </section>

      <PhotoTable photos={TABLE} spares={SPARES}>
        <h2 id="rush-table-title" className="rush-display">Come meet us.</h2>
        <p className="rush-hint" id="rush-table-hint">Tap to open a photo, or drag it sideways to move it.<span className="sr-only"> Use the arrow keys to move a focused photo.</span></p>
      </PhotoTable>

      <section className="rush-steps" aria-labelledby="rush-steps-title">
        <div className="rush-steps-head">
          <h2 id="rush-steps-title" className="rush-display">How rush works</h2>
          <Link href={studentAction.href} className="rush-button rush-button-ink">{studentAction.href === "/apply" ? "Apply now" : "Everything About Joining"} <Arrow /></Link>
        </div>
        <RushStepList>
          {RECRUITMENT_STEPS.map((step, i) => (
            <li key={step.title} className="rush-step">
              <div className="rush-step-photo"><Image src={STEP_PHOTOS[i].src} alt={STEP_PHOTOS[i].alt} fill sizes="(max-width: 900px) 50vw, 25vw" /></div>
              <h3>{step.title}</h3>
              <small>{step.eyebrow}</small>
            </li>
          ))}
        </RushStepList>
      </section>

      {/* The closing ask is set over the bonfire photo: one end card instead of a dark photo strip and an empty band. */}
      <RushCloser status={statusLine} action={studentAction} secondary={{ href: "/team", label: "Meet the club" }} photo={{ src: "/mecg/rush/bonfire.jpg", alt: "MECG members gathered around a bonfire under string lights at night", position: "50% 100%" }} />
      </div>
    </main>
  );
}
