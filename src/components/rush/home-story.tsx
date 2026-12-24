// design-owner: client:MECG because this is the MECG club website under the club's own identity
// The home page's story: how MECG started, how it grew, what a semester is like, and where the reader comes in.
// Every fact comes from src/lib/site-content.ts. Do not add dates or numbers that are not published there.

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { SoloGear } from "./gear-train";
import ScrollStage from "./scroll-stage";
import { CLIENT_FAQS, FOUNDERS, PAST_PROJECTS, SEMESTER_FACTS, SERVICES, STORY_YEARS } from "@/lib/site-content";

type Vars = CSSProperties & Record<`--${string}`, string | number>;

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

/** Words that darken from grey to ink as the stage plays, between `from` and `to` of its progress. */
function Reveal({ text, from, to }: { text: string; from: number; to: number }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, index) => (
        <span key={index} className="story-word" style={{ "--t": (from + ((to - from) * index) / words.length).toFixed(4) } as Vars}>{word}{index < words.length - 1 ? " " : ""}</span>
      ))}
    </>
  );
}

/** A count that runs once (pinned: with the scroll; phones: on arrival). The final value is server-rendered. */
function Count({ value, from = 0, start, end, beats }: { value: string; from?: number; start: number; end: number; beats?: readonly string[] }) {
  const number = Number.parseInt(value, 10);
  const suffix = value.replace(/^\d+/, "");
  return (
    <>
      <span aria-hidden="true" className="story-count" data-count-from={from} data-count-to={number} data-count-suffix={suffix} data-count-start={start} data-count-end={end} data-count-beats={beats?.join(",")}>{value}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

/**
 * The year as an odometer: the shared digits stay put and the last one rolls, in orange, from one beat's year to the
 * next. Visual only; each beat states its year in text.
 */
function Odometer({ years }: { years: readonly string[] }) {
  let shared = 0;
  while (shared < years[0].length && years.every(year => year[shared] === years[0][shared])) shared += 1;
  return (
    <p className="story-odometer rush-display" aria-hidden="true">
      {years[0].slice(0, shared)}
      <span className="story-odometer-window">
        <span className="story-odometer-reel">{years.map(year => <span key={year}>{year.slice(shared)}</span>)}</span>
      </span>
    </p>
  );
}

const TALLIES = [["members", "Members"], ["majors", "Majors"], ["projects", "Projects"]] as const;

// The story in four years. Counts come from STORY_YEARS.
const BEATS = [
  { ...storyYear("2023"), label: "Founded" },
  { ...storyYear("2024"), label: "First members" },
  { ...storyYear("2025"), label: "Growing" },
  { ...storyYear("2026"), label: "Today" },
] as const;

function storyYear(year: (typeof STORY_YEARS)[number]["year"]) {
  const { members, majors, projects } = STORY_YEARS.find(item => item.year === year)!;
  return { year, members, majors, projects };
}

type Print = { src: string; alt: string; caption: string; ratio: number; x: number; y: number; w: number; r: number; zoom?: number; focus?: string };

/**
 * The prints dealt onto the table, by the year they land. The table is a square 100 units a side: x and y place a
 * print's centre, w is its width and r its resting tilt. zoom and focus crop a photo in on its people, because a print
 * is small. The founders sit in the middle and the club closes in around them, so check every caption and face stays
 * clear when a print moves.
 */
const PILES: readonly (readonly Print[])[] = [
  [
    { src: FOUNDERS.photo, alt: FOUNDERS.photoAlt, caption: "The Founders", ratio: 4 / 5, x: 50, y: 50, w: 38, r: -1.5 },
  ],
  [
    { src: "/mecg/rush/fall-2024-group.jpg", alt: "MECG members in business attire gathered in a conference room", caption: "Fall 2024", ratio: 3 / 2, x: 54, y: 14, w: 37, r: 2.5, zoom: 1.04, focus: "50% 80%" },
    { src: "/mecg/rush/office-visit-keystone.jpg", alt: "MECG members on an office visit at The Keystone Group", caption: "The Keystone Group", ratio: 3 / 2, x: 16, y: 49, w: 36, r: -3, zoom: 1.06, focus: "50% 72%" },
  ],
  [
    { src: "/mecg/rush/trek-to-detroit.jpg", alt: "MECG members posing in front of the Spirit of Detroit statue", caption: "Trek to Detroit", ratio: 447 / 375, x: 85, y: 53, w: 32, r: 3 },
    { src: "/mecg/rush/chicago-trek-overhead.jpg", alt: "The club in suits looking up at the camera in downtown Chicago", caption: "Chicago Trek", ratio: 1, x: 22, y: 17, w: 28, r: -5, zoom: 1.12, focus: "50% 52%" },
    { src: "/mecg/rush/retreat.jpg", alt: "MECG members posing together at the club retreat", caption: "Retreat", ratio: 3 / 2, x: 50, y: 86, w: 38, r: 1.5, zoom: 1.1, focus: "55% 88%" },
  ],
  [
    { src: "/mecg/rush/board-intro-2026.jpg", alt: "The 2026 board standing in front of a presentation", caption: "The 2026 Board", ratio: 4 / 3, x: 18, y: 81, w: 33, r: 3, zoom: 1.25, focus: "50% 72%" },
    { src: "/mecg/members-board-professional.jpeg", alt: "MECG members in suits on an office staircase", caption: "Office Visit", ratio: 6 / 7, x: 87, y: 19, w: 26, r: 4, zoom: 1.12, focus: "52% 60%" },
    { src: "/mecg/community-formal-group.jpeg", alt: "MECG members dressed up together at the club formal", caption: "Formal", ratio: 4 / 3, x: 83, y: 84, w: 33, r: -4, zoom: 1.08, focus: "50% 60%" },
  ],
];

const FINALE = { src: "/mecg/rush/chapter-dinner-lit.jpg", alt: "Members packed around long dinner tables under a neon sign that says love" } as const;

/** Where the pinned stage hands over to the second and third beats. */
const BEAT_STARTS = [0.2, 0.4, 0.6, 0.8] as const;
const QUESTION = SERVICES[0];

const SENIOR_REVIEW = CLIENT_FAQS.some(([question, answer]) => question === "Who does the work?" && answer.includes("reviews every deliverable"));

type FeaturedProject = { title: string; slug: string; clientLabel?: string | null; semester?: string | null } | null;

// One photo per project step, none of them used elsewhere on home.
const STEP_PHOTOS = [
  { src: "/mecg/members-professional.jpeg", alt: "MECG members in suits outside PwC in Chicago", caption: "Office visit · PwC" },
  { src: "/mecg/rush/why-join-staircase.jpg", alt: "Thirteen MECG members in business attire on a stone staircase", caption: "The team" },
  { src: "/mecg/chapter-presentation-2026.jpeg", alt: "MECG members in suits in front of slides reading MECG Consulting, Final Deliverable", caption: "Final deliverable" },
] as const;

/**
 * A project step: the step's line, a photo, and a card that hangs off the photo's edge.
 * Pinned, the photo wipes up over the last one and drifts inside its frame while the card drifts faster,
 * driven by the step's own share of the scroll (--a to --b).
 */
function SemesterStep({ index, range, title, line, photo, action, children }: {
  index: number;
  range: readonly [number, number];
  title: string;
  line: string;
  photo: { src: string; alt: string; caption: string };
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = `semester-step-${index}`;
  return (
    <article className="semester-panel" data-for={index} aria-labelledby={id} style={{ "--a": range[0], "--b": range[1] } as Vars}>
      <div className="semester-copy">
        <h3 id={id}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{title}</h3>
        <p className="semester-line rush-display">{line}</p>
        {action}
      </div>
      <figure className="semester-photo">
        <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 900px) 92vw, 60vw" />
        <figcaption className="semester-photo-tag">{photo.caption}</figcaption>
      </figure>
      <div className="semester-card">{children}</div>
    </article>
  );
}

function Beat({ index, children }: { index: 0 | 1 | 2 | 3; children: ReactNode }) {
  const beat = BEATS[index];
  const previous = index > 0 ? BEATS[index - 1] : null;
  return (
    <div className="story-phase" data-for={index}>
      <p className="story-year rush-display">{beat.year.slice(0, -1)}<span>{beat.year.slice(-1)}</span></p>
      <p className="story-label">{beat.label}</p>
      {children}
      <dl className="story-stats">
        {TALLIES.filter(([key]) => beat[key]).map(([key, name]) => (
          <div key={key}>
            <dt>{name}</dt>
            <dd><Count value={beat[key]} from={Number.parseInt(previous?.[key] ?? "0", 10) || 0} start={0} end={1} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Which way a print leaves the table when it makes room: straight out from the middle of the pile. */
function away({ x, y }: Print) {
  const [dx, dy] = [x - 50, y - 50];
  const length = Math.hypot(dx, dy) || 1;
  return { "--dx": (dx / length).toFixed(3), "--dy": (dy / length).toFixed(3) };
}

/** One year's prints. Pinned, they land on the table at their place; elsewhere they sit under that year's words. */
function Pile({ index }: { index: number }) {
  return (
    <div className="story-pile" data-for={index}>
      {PILES[index].map((print, order) => (
        <figure
          key={print.src}
          className="story-print"
          data-arrive=""
          style={{ "--x": print.x, "--y": print.y, "--w": print.w, "--r": `${print.r}deg`, "--ratio": print.ratio, "--i": order, "--zoom": print.zoom ?? 1, "--focus": print.focus ?? "50% 50%", ...away(print) } as Vars}
        >
          <span className="story-print-photo"><Image src={print.src} alt={print.alt} fill sizes="(max-width: 900px) 46vw, 26vw" /></span>
          <figcaption>{print.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function StoryStage() {
  return (
    <ScrollStage className="story" labelledBy="story-title" phases={BEAT_STARTS}>
      <h2 id="story-title" className="sr-only">How MECG started</h2>
      <div className="story-sticky">
        <div className="story-text">
          <Beat index={0}>
            <p className="story-line"><Reveal text="Michigan had few ways to try consulting outside the business school." from={0.02} to={0.1} /> <strong><Reveal text="So two engineering students started one." from={0.11} to={0.17} /></strong></p>
            <p className="story-note">{FOUNDERS.names}, Class of 2026</p>
          </Beat>
          <Beat index={1}>
            <p className="story-line">The first cohort joins, open to any major and any year.</p>
          </Beat>
          <Beat index={2}>
            <p className="story-line">Professional development progresses through treks, speaker panels, and coffee chats.</p>
          </Beat>
          <Beat index={3}>
            <p className="story-line">Still making room.</p>
          </Beat>
          {/* Pinned, one year rolls through the beats in place of each beat's own. */}
          <Odometer years={BEATS.map(beat => beat.year)} />
        </div>
        {/* Pinned, one row of figures climbs through the beats in place of each beat's own. */}
        <dl className="story-tally" aria-hidden="true">
          {TALLIES.map(([key, name]) => (
            <div key={key} data-tally={key}>
              <dt>{name}</dt>
              <dd><Count value={BEATS[3][key]} start={0} end={1} beats={[...BEATS.map(beat => beat[key]), BEATS[3][key]]} /></dd>
            </div>
          ))}
        </dl>
        <div className="story-prints">
          <div className="story-table">{PILES.map((_, index) => <Pile key={index} index={index} />)}</div>
          {/* The club, all at once: the table makes room and this opens to fill the screen. */}
          <figure className="story-finale" data-arrive="">
            <span className="story-print-photo"><Image src={FINALE.src} alt={FINALE.alt} fill sizes="100vw" /></span>
          </figure>
        </div>
      </div>
    </ScrollStage>
  );
}

export function SemesterStage({ project }: { project: FeaturedProject }) {
  const clients = PAST_PROJECTS.slice(0, 6);
  const team = SEMESTER_FACTS.find(([label]) => label === "Team")?.[1] ?? "";
  const facts = [
    SEMESTER_FACTS.find(([label]) => label === "Length")?.[1],
    SENIOR_REVIEW ? "A senior lead reviews every deliverable" : undefined,
  ].filter(Boolean);
  return (
    <ScrollStage className="semester" labelledBy="semester-title" phases={[0.36, 0.68]}>
      <div className="semester-sticky">
        <SoloGear size={3} className="semester-gear" />
        <header className="semester-head">
          <h2 id="semester-title" className="rush-display">A semester on one client’s question.</h2>
          <ol className="semester-rail" aria-label="Project steps">
            {["The question", "The research", "The handoff"].map((label, index) => (
              <li key={label} data-step={index}><span>{String(index + 1).padStart(2, "0")}</span>{label}</li>
            ))}
            <span className="semester-rail-fill" aria-hidden="true" />
          </ol>
        </header>

        <div className="semester-panels">
          <SemesterStep index={0} range={[0, 0.36]} title="The question" line="We agree with the client on the decision they need to make." photo={STEP_PHOTOS[0]}>
            <figure className="semester-brief">
              <blockquote className="rush-display">{QUESTION.question}</blockquote>
              <figcaption>Asked by {QUESTION.askedBy.charAt(0).toLowerCase()}{QUESTION.askedBy.slice(1)}</figcaption>
            </figure>
          </SemesterStep>

          <SemesterStep index={1} range={[0.36, 0.68]} title="The research" line="The team interviews people, analyzes data, and compares options." photo={STEP_PHOTOS[1]}>
            <div className="semester-team">
              <p className="semester-team-size rush-display">{team.replace(" members", "")}</p>
              <div>
                <p className="semester-team-label">students on every team</p>
                <ul>{facts.map(fact => <li key={fact}>{fact}</li>)}</ul>
              </div>
            </div>
          </SemesterStep>

          <SemesterStep
            index={2}
            range={[0.68, 1]}
            title="The handoff"
            line="We present a recommendation and the client’s next steps."
            photo={STEP_PHOTOS[2]}
            action={project ? (
              <p className="semester-case"><b>{project.title}</b><Link href={`/work/${project.slug}`} className="rush-link">Read the case study <Arrow /></Link></p>
            ) : (
              <p className="semester-case"><Link href="/work" className="rush-link">See client work <Arrow /></Link></p>
            )}
          >
            <div className="semester-clients">
              <h4>Recent clients</h4>
              <ul>
                {clients.map((client, index) => (
                  <li key={client.name} style={{ "--i": index } as Vars} title={client.name}>
                    <span className="semester-logo"><Image src={client.logo} alt={client.name} fill sizes="120px" className="object-contain" /></span>
                  </li>
                ))}
              </ul>
            </div>
          </SemesterStep>
        </div>
      </div>
    </ScrollStage>
  );
}

export function YourTurn({ href, label }: { href: string; label: string }) {
  return (
    <section className="turn" aria-labelledby="turn-title">
      <div className="turn-photo" aria-hidden="true">
        <Image src="/mecg/rush/retreat-lake.jpg" alt="" fill sizes="100vw" />
      </div>
      <div className="turn-body">
        <h2 id="turn-title" className="rush-display"><span className="turn-season">Winter 2027</span> Your turn.</h2>
        <div className="turn-side">
          <p>No experience needed. Every major is welcome.</p>
          <div className="turn-actions">
            <Link href={href} className="rush-button">{label} <Arrow /></Link>
            <Link href="/join#rush-dates" className="rush-link">See rush dates</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
