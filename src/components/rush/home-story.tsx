// design-owner: client:MECG because this is the MECG club website under the club's own identity
// The home page's story: how MECG started, how it grew, what a semester is like, and where the reader comes in.
// Every fact comes from src/lib/site-content.ts and src/lib/join-content.ts. Do not add dates or numbers that are not published there.

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import ScrollStage from "./scroll-stage";
import { CLIENT_FAQS, FOUNDERS, PAST_PROJECTS, SEMESTER_FACTS, SERVICES, STATS, STORY_YEARS } from "@/lib/site-content";
import { RECRUITMENT_STEPS } from "@/lib/join-content";

type Vars = CSSProperties & Record<`--${string}`, string | number>;

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

function stat(label: string) {
  const value = STATS.find(item => item.label === label)?.value ?? "";
  return { value, number: Number.parseInt(value, 10), suffix: value.replace(/^\d+/, "") };
}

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

/**
 * The year as an odometer: the shared digits stay put and the last ones roll
 * from one phase's year to the next. Visual only; each phase states its year in text.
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

/** A count that runs once (pinned: with the scroll; phones: on arrival). The final value is server-rendered. */
function Count({ value, from = 0, start, end, steps }: { value: string; from?: number; start: number; end: number; steps?: readonly (readonly [number, number, string])[] }) {
  const number = Number.parseInt(value, 10);
  const suffix = value.replace(/^\d+/, "");
  return (
    <>
      <span aria-hidden="true" className="story-count" data-count-from={from} data-count-to={number} data-count-suffix={suffix} data-count-start={start} data-count-end={end} data-count-steps={steps ? JSON.stringify(steps) : undefined}>{value}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

// The prints dealt onto the stage, in order. x and y place the print's centre on the stage (percent),
// w is its width (percent of the stage), r its resting tilt, t the progress at which it lands and
// z its depth: 0 sits far back (small, soft, slow), 2 sits up front (sharp, deep shadow, fast).
const PRINTS = [
  { src: "/mecg/rush/fall-2024-group.jpg", alt: "MECG members in business attire gathered in a conference room", caption: "Fall 2024", align: "top", x: 80, y: 15.5, w: 34, r: 3, t: 0.34, z: 2 },
  { src: "/mecg/rush/office-visit-keystone.jpg", alt: "MECG members on an office visit at The Keystone Group", caption: "The Keystone Group", x: 16, y: 70, w: 30, r: -2, t: 0.52, z: 1 },
  { src: "/mecg/rush/chicago-trek-overhead.jpg", alt: "The club in suits looking up at the camera in downtown Chicago", caption: "Chicago Trek", tall: true, anchor: "founders", x: 40, y: 44, w: 17, r: -3, t: 0.62, z: 0 },
  { src: "/mecg/rush/trek-to-detroit.jpg", alt: "MECG members posing in front of the Spirit of Detroit statue", caption: "Trek to Detroit", anchor: "founders-right", x: 85, y: 60, w: 26, r: 4, t: 0.42, z: 2 },
  { src: "/mecg/rush/board-intro-2026.jpg", alt: "The 2026 board standing in front of a presentation", caption: "The 2026 Board", nudge: "0 0.7cm", x: 56, y: 90, w: 30, r: 1, t: 0.72, z: 1 },
  { src: "/mecg/rush/retreat.jpg", alt: "MECG members posing together at the club retreat", caption: "Retreat", anchor: "formal", align: "top", x: 50, y: 15.5, w: 24, r: -2, t: 0.8, z: 0 },
] as const;

const QUESTIONS = [SERVICES[0], SERVICES[1], SERVICES[5]] as const;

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

/** Each year spans an equal share of the stage, and a counter rests on that year's listed number for the last part of it. */
const YEAR_LENGTH = 1 / STORY_YEARS.length;
const REST = 0.06;

/** A counter's keyframes across the whole stage: it moves with the scroll through each year and reaches that year's listed number at its end. */
function stepsFor(key: "members" | "majors" | "projects") {
  const suffix = (index: number) => STORY_YEARS[index][key].replace(/^\d+/, "");
  const number = (index: number) => Number.parseInt(STORY_YEARS[index][key], 10) || 0;
  const steps: [number, number, string][] = [[0, number(0), suffix(0)]];
  STORY_YEARS.forEach((_, index) => {
    const end = (index + 1) * YEAR_LENGTH;
    if (index > 0) steps.push([end - REST, number(index), suffix(index)]);
    steps.push([end, number(index), suffix(index)]);
  });
  return steps;
}

/** One year's counts. In the pinned stage they follow the scroll through every year; elsewhere each shows its own year's figures. */
function StoryStats({ index }: { index: number }) {
  const current = STORY_YEARS[index];
  const previous = index > 0 ? STORY_YEARS[index - 1] : null;
  const start = index * YEAR_LENGTH;
  const rows = (["members", "majors", "projects"] as const).map(key => ({
    key,
    label: key.charAt(0).toUpperCase() + key.slice(1),
    value: current[key],
    from: previous ? Number.parseInt(previous[key], 10) || 0 : 2,
  })).filter(row => row.value);
  return (
    <dl className="story-stats">
      {rows.map(row => (
        <div key={row.label}><dt>{row.label}</dt><dd className="rush-display"><Count value={row.value} from={row.from} start={start + 0.01} end={start + 0.1} steps={stepsFor(row.key)} /></dd></div>
      ))}
    </dl>
  );
}

export function StoryStage() {
  const members = stat("Members");
  const founded = stat("Founded").value;
  return (
    <ScrollStage className="story" labelledBy="story-title" phases={[0.25, 0.5, 0.75]}>
      <h2 id="story-title" className="sr-only">How MECG started</h2>
      <div className="story-sticky">
        <div className="story-text">
          <div className="story-phase" data-for="0">
            <p className="story-label">Founded</p>
            <p className="story-year rush-display" aria-hidden="true">{founded}</p>
            <p className="story-line"><span className="sr-only">In {founded}: </span><Reveal text="Michigan had few ways to try consulting outside the business school." from={0.02} to={0.1} /> <strong><Reveal text="So two engineering students started one." from={0.11} to={0.18} /></strong></p>
            <p className="story-note">{FOUNDERS.names}, Class of 2026</p>
            <StoryStats index={0} />
          </div>
          <div className="story-phase" data-for="1">
            <p className="story-label">First Members</p>
            <p className="story-year rush-display" aria-hidden="true">2024</p>
            <p className="story-line"><span className="sr-only">Winter 2024: </span>The first cohort joins, open to any major and any year.</p>
            <StoryStats index={1} />
          </div>
          <div className="story-phase" data-for="2">
            <p className="story-label">Growing</p>
            <p className="story-year rush-display" aria-hidden="true">2025</p>
            <p className="story-line"><span className="sr-only">2025: </span>Professional development progresses through treks, speaker panels, and coffee chats.</p>
            <StoryStats index={2} />
          </div>
          <div className="story-phase" data-for="3">
            <p className="story-label">Today</p>
            <p className="story-year rush-display" aria-hidden="true">2026</p>
            <p className="story-line"><span className="sr-only">2026: </span>MECG grows to {members.value} members.</p>
            <StoryStats index={3} />
          </div>
          <Odometer years={STORY_YEARS.map(item => item.year)} />
          <span className="story-track" aria-hidden="true"><span /></span>
        </div>
        <div className="story-prints">
          <figure className="story-print story-print-founders" data-arrive="">
            <span className="story-print-photo"><Image src={FOUNDERS.photo} alt={FOUNDERS.photoAlt} fill sizes="(max-width: 900px) 92vw, 640px" /></span>
            <figcaption>The Founders</figcaption>
          </figure>
          {PRINTS.map((print, index) => (
            <figure
              key={print.src}
              className="story-print"
              data-tall={"tall" in print ? "" : undefined}
              data-anchor={"anchor" in print ? print.anchor : undefined}
              data-align={"align" in print ? print.align : undefined}
              data-arrive=""
              data-depth={print.z}
              style={{ "--x": print.x, "--y": print.y, "--w": print.w, "--r": `${print.r}deg`, "--t": print.t, "--i": index, "--z": print.z, translate: "nudge" in print ? print.nudge : undefined } as Vars}
            >
              <span className="story-print-photo"><Image src={print.src} alt={print.alt} fill sizes="(max-width: 900px) 46vw, 400px" /></span>
              <figcaption>{print.caption}</figcaption>
            </figure>
          ))}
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
    SEMESTER_FACTS.find(([label]) => label === "Confidentiality")?.[1],
    SENIOR_REVIEW ? "A senior lead reviews every deliverable" : undefined,
  ].filter(Boolean);
  return (
    <ScrollStage className="semester" labelledBy="semester-title" phases={[0.36, 0.68]}>
      <div className="semester-sticky">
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
            <ul className="semester-briefs" aria-label="Questions clients have brought us">
              {QUESTIONS.map((item, index) => (
                <li key={item.title} className="semester-brief" data-back={index > 0 ? "" : undefined}>
                  <figure>
                    <blockquote className="rush-display">{item.question}</blockquote>
                    <figcaption>Asked by {item.askedBy.charAt(0).toLowerCase()}{item.askedBy.slice(1)} · {item.title}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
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
                  <li key={client.name} style={{ "--i": index } as Vars}>
                    <span className="semester-logo"><Image src={client.logo} alt="" fill sizes="96px" className="object-contain" /></span>
                    <span>{client.name}</span>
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
      <ol className="turn-years" aria-label="MECG so far">
        <li>2023<span>Founded</span></li>
        <li>2024<span>First Cohort</span></li>
        <li>2025<span>Growth</span></li>
        <li aria-current="step">2026<span>{stat("Members").value} Members</span></li>
      </ol>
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
      <ol className="turn-steps" aria-label="How rush works">
        {RECRUITMENT_STEPS.map(step => (
          <li key={step.title}><span className="rush-display">{step.number}</span><b>{step.title}</b><small>{step.eyebrow}</small></li>
        ))}
      </ol>
    </section>
  );
}
