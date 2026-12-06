// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Link from "next/link";
import RushReel, { type ReelFrame } from "@/components/rush/rush-reel";
import PhotoTable, { type SparePrint, type TablePhoto } from "@/components/rush/photo-table";
import { marketingMetadata } from "@/lib/seo";
import { getFeaturedPublicProject } from "@/lib/projects/public-projects";
import { fetchPublicRecruitment, recruitmentAction } from "@/lib/public-recruitment";
import { publicRushSchedule } from "@/lib/public-rush-schedule";
import { nextRushEvent } from "@/lib/rush-week";
import RushNext from "@/components/rush/rush-next";
import { SemesterStage, StoryStage, YourTurn } from "@/components/rush/home-story";
import "./story.css";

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
  { src: "/mecg/rush/mecg-group-presentation.jpg", alt: "Eight MECG members standing beneath two screens that say Welcome to MECG", caption: "MECG Group Photo", detail: "MECG members pose together in front of the club’s welcome screens.", x: 0.58, y: 0.28, r: 3, w: 344, featured: true },
];

// Real club photos not used elsewhere on home, dealt into the table on each visit.
const SPARES: SparePrint[] = [
  { src: "/mecg/community-green-day.jpeg", alt: "Five members in green on a street in Ann Arbor", caption: "St. Patrick's Day", detail: "Members dressed in green for St. Patrick’s Day in Ann Arbor." },
  { src: "/mecg/community-maize-day.jpeg", alt: "Two members in Michigan jerseys outside", caption: "Jersey Day", detail: "Two MECG members in their Michigan jerseys." },
  { src: "/mecg/community-formal-pair.jpeg", alt: "Two members in Michigan scarves on the field after the national championship", caption: "National Champs", detail: "On the field after Michigan’s national championship win.", tall: true },
];

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function HomePage() {
  const [recruitment, project] = await Promise.all([fetchPublicRecruitment(), getFeaturedPublicProject()]);
  const now = new Date();
  const schedule = publicRushSchedule(recruitment, now.getTime());
  const next = nextRushEvent(schedule.events, now);
  const studentAction = recruitmentAction(recruitment.cycle, { now: now.getTime(), inactiveHref: "/join", inactiveLabel: "How Rush Works" });
  return (
    <main id="main-content" data-rush>
      <RushReel frames={REEL}>
        <h1 id="rush-title" className="rush-display"><span>Welcome</span>{" "}<span>to <span className="rush-hot">MECG.</span></span></h1>
        <div className="rush-reel-side">
          <p>Michigan’s student consulting club. Real clients, all majors, no experience needed.</p>
          <Link href={studentAction.href} className="rush-button">{studentAction.label} <Arrow /></Link>
        </div>
      </RushReel>

      <RushNext next={next} recruitment={recruitment} now={now.getTime()} />

      <StoryStage />

      <SemesterStage project={project ?? null} />

      <PhotoTable photos={TABLE} spares={SPARES}>
        <h2 id="rush-table-title" className="rush-display">Come meet us.</h2>
        <p className="rush-hint" id="rush-table-hint">Tap to open a photo, or drag it sideways to move it.<span className="sr-only"> Use the arrow keys to move a focused photo.</span></p>
      </PhotoTable>

      <YourTurn href={studentAction.href} label={studentAction.href === "/apply" ? "Apply now" : studentAction.label} />
    </main>
  );
}
