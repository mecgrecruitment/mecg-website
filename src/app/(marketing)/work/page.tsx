// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { MARKETING_METADATA, marketingBreadcrumbs } from "@/lib/seo";
import ClientProjectGrid from "@/components/client-project-grid";
import RushCloser from "@/components/rush/rush-closer";
import ProjectCard from "@/components/project-card";
import { listPublicProjectCards } from "@/lib/projects/public-projects";
import { serializeJsonLd } from "@/lib/json-ld";
import { CLIENT_FAQS, ENGAGEMENT_STEPS, PAST_PROJECTS, SERVICES } from "@/lib/site-content";
import "./work.css";

export const revalidate = 60;

export const metadata: Metadata = MARKETING_METADATA.work;

const BREADCRUMB_JSON_LD = marketingBreadcrumbs([
  { name: "Home", path: "/home" },
  { name: "Client Services", path: "/work" },
]);

const FIGURES = [
  ["1", "semester"],
  ["6–8", "students per team"],
  ["30+", "projects since 2023"],
] as const;

function questionHref(service: (typeof SERVICES)[number]) {
  return `/contact?subject=${encodeURIComponent(`${service.title} project inquiry`)}&question=${encodeURIComponent(service.question)}#message`;
}

function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

export default async function WorkPage() {
  const publicProjects = await listPublicProjectCards();

  return (
    <main id="main-content" data-rush className="identity-work">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(BREADCRUMB_JSON_LD) }} />
      <section className="ask" aria-labelledby="work-title">
        <div className="ask-copy">
          <h1 id="work-title" className="rush-display"><span>Bring us</span>{" "}<span>a question<span className="rush-stop">.</span></span></h1>
          <p>A team of Michigan students researches it for a semester and hands you a recommendation.</p>
          <Link href="/contact#message" className="rush-button">Discuss A Project <Arrow /></Link>
          <dl aria-label="At a glance">{FIGURES.map(([figure, label]) => <div key={label}><dt>{label}</dt><dd>{figure}</dd></div>)}</dl>
        </div>
        <figure className="ask-photo">
          <Image src="/mecg/members-professional.jpeg" alt="MECG members in suits on a visit to PwC in Chicago" fill preload sizes="(max-width: 900px) 100vw, 56vw" />
        </figure>
      </section>

      {/* An issue tree: the heading is the root, each area is a branch, each question a leaf. */}
      <section id="questions" className="tree" aria-labelledby="questions-title">
        <div className="tree-root">
          <h2 id="questions-title" className="rush-display">Questions clients bring us</h2>
          <p>Real questions from recent projects. MECG is open to all types of problems.</p>
        </div>
        <ul>
          {SERVICES.map(service => (
            <li key={service.title}>
              <Link href={questionHref(service)}><small>{service.title} <span>· {service.askedBy}</span></small><b>{service.question}</b><Arrow /></Link>
            </li>
          ))}
          <li><Link href="/contact#message"><small>Something else</small><b>Tell us your question anyway</b><Arrow /></Link></li>
        </ul>
      </section>

      <section className="rush-clientlist" aria-labelledby="clients-title">
        <div className="rush-section-head">
          <h2 id="clients-title" className="rush-display">Who we’ve worked with</h2>
          <p>From automakers and commodity traders to Michigan golf courses and adventure parks, MECG is open to partnering with any industry.</p>
        </div>
        {publicProjects.length > 0 ? <div className="rush-cases">{publicProjects.map(project => <ProjectCard key={project.slug} project={project} />)}</div> : null}
        <ClientProjectGrid projects={PAST_PROJECTS} />
      </section>

      {/* A workplan read as a waterfall: each stage starts further right and its bar ends in what the client gets. */}
      <section className="workplan" aria-labelledby="engagement-title">
        <h2 id="engagement-title" className="rush-display">How a project works</h2>
        <ol>
          {ENGAGEMENT_STEPS.map(([number, title, body, result], index) => (
            <li key={title} style={{ "--stage": index } as CSSProperties}>
              <div><h3><span aria-hidden="true">{Number(number)}</span> {title}</h3><p>{body}</p></div>
              <p className="workplan-result"><span>You get</span> {result}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rush-faq" aria-labelledby="client-questions">
        <div><h2 id="client-questions" className="rush-display">Practical details</h2></div>
        <div className="rush-faq-list">
          {CLIENT_FAQS.map(([question, answer]) => (
            <details key={question}>
              <summary><span>{question}</span><span aria-hidden="true">+</span></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <RushCloser title="Have a decision coming up?" status="A team of 6–8 Michigan students works on it for a semester and hands you a recommendation." action={{ href: "/contact#message", label: "Discuss A Project" }} secondary={{ href: "mailto:mecg-board@umich.edu", label: "Email the board" }} />
    </main>
  );
}
