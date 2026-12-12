// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA, marketingBreadcrumbs } from "@/lib/seo";
import ClientProjectGrid from "@/components/client-project-grid";
import RushCloser from "@/components/rush/rush-closer";
import ProjectCard from "@/components/project-card";
import { listPublicProjectCards } from "@/lib/projects/public-projects";
import { serializeJsonLd } from "@/lib/json-ld";
import { CLIENT_FAQS, ENGAGEMENT_STEPS, PAST_PROJECTS, SERVICES } from "@/lib/site-content";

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
      <section className="rush-hero rush-hero-work" aria-labelledby="work-title">
        <Image src="/mecg/members-professional.jpeg" alt="MECG members in suits on a visit to PwC in Chicago" fill preload sizes="100vw" />
        <div className="rush-hero-copy">
          <h1 id="work-title" className="rush-display"><span>Bring us a</span>{" "}<span className="rush-hot">question.</span></h1>
          <div className="rush-reel-side">
            <p>A team of Michigan students researches it for a semester and hands you a recommendation.</p>
            <Link href="/contact#message" className="rush-button">Discuss A Project <Arrow /></Link>
          </div>
        </div>
      </section>

      <section className="rush-figures" aria-label="At a glance">
        <dl>{FIGURES.map(([figure, label]) => <div key={label}><dd>{figure}</dd><dt>{label}</dt></div>)}</dl>
      </section>

      <section id="questions" className="rush-questions" aria-labelledby="questions-title">
        <div className="rush-section-head">
          <h2 id="questions-title" className="rush-display">Questions clients <span>bring us</span></h2>
          <p>Real questions from recent projects. MECG is open to all types of problems.</p>
          <Image className="rush-project-photo" src="/mecg/chapter-presentation-2026.jpeg" alt="MECG members at a chapter presentation" width={720} height={480} sizes="(max-width: 900px) 90vw, 34vw" />
        </div>
        <ul>
          {SERVICES.map(service => (
            <li key={service.title}>
              <Link href={questionHref(service)}><small>{service.title} <span className="rush-question-client">{service.askedBy}</span></small><span>{service.question}</span><Arrow /></Link>
            </li>
          ))}
          <li><Link href="/contact#message"><small>Something else</small><span>Tell us your question anyway</span><Arrow /></Link></li>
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

      <section className="rush-engagement" aria-labelledby="engagement-title">
        <h2 id="engagement-title" className="rush-display">How a project <span className="rush-hot">works</span></h2>
        <ol>
          {ENGAGEMENT_STEPS.map(([number, title, body, result]) => (
            <li key={title}>
              <span aria-hidden="true">{Number(number)}</span>
              <h3>{title}</h3>
              <p>{body}</p>
              <p className="rush-engagement-result"><span>You get</span> <b>{result}</b></p>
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
