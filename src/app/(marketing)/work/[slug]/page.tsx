// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import { marketingMetadata, marketingBreadcrumbs } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import PageHandoff from "@/components/page-handoff";
import { getPublicProject } from "@/lib/projects/public-projects";
import { serializeJsonLd } from "@/lib/json-ld";

type ProjectPageProps = {
  readonly params: Promise<{ slug: string }>;
};

// Approved projects can be published or withdrawn after deployment.
// Resolve each request through the public release boundary instead of a build-time slug list.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = await getPublicProject(slug);

  if (!project) notFound();

  return marketingMetadata({
    title: project.title,
    description: project.decision,
    path: `/work/${slug}`,
    image: null,
  });
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const project = await getPublicProject(slug);

  if (!project) notFound();

  const breadcrumbJsonLd = marketingBreadcrumbs([
    { name: "Home", path: "/home" },
    { name: "Client Services", path: "/work" },
    { name: project.title, path: `/work/${slug}` },
  ]);

  return (
    <main id="main-content" data-rush className="identity-case-study">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }} />
      <section className="rush-case-head" aria-labelledby="case-title">
        <Link href="/work" className="rush-link">← Client work</Link>
        <p className="rush-case-meta">{`${project.industry} · ${project.semester} · For ${project.clientLabel}`}</p>
        <h1 id="case-title" className="rush-display">{project.title}</h1>
        <div className="rush-case-question">
          <p>The question we started from</p>
          <p className="rush-display">{project.decision}</p>
        </div>
      </section>

      <section className="rush-case-row" aria-labelledby="context-title">
        <h2 id="context-title" className="rush-display">Context</h2>
        <div>
          <p className="rush-case-lead">{project.context}</p>
          {project.constraints.length > 0 ? <ul>{project.constraints.map(constraint => <li key={constraint}>{constraint}</li>)}</ul> : null}
        </div>
      </section>

      <section className="rush-engagement" aria-labelledby="method-title">
        <h2 id="method-title" className="rush-display">How the team worked</h2>
        <ol>
          {project.methods.map((method, index) => (
            <li key={method}>
              <span aria-hidden="true">{index + 1}</span>
              <p>{method}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rush-case-row" aria-labelledby="deliverables-title">
        <h2 id="deliverables-title" className="rush-display">What MECG delivered</h2>
        <div>
          <ul>{project.deliverables.map(deliverable => <li key={deliverable}>{deliverable}</li>)}</ul>
          {project.handoff ? <p className="rush-case-lead">{project.handoff}</p> : null}
        </div>
      </section>

      <section className="rush-case-row rush-case-row-wash" aria-labelledby="member-work-title">
        <h2 id="member-work-title" className="rush-display">The work students owned</h2>
        <ul>{project.memberWork.map(item => <li key={item}>{item}</li>)}</ul>
      </section>

      <PageHandoff label="Start a project" title="Have a similar question?" href="/contact#message" action="Discuss a similar project" />
    </main>
  );
}
