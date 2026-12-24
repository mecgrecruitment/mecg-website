// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MARKETING_METADATA } from "@/lib/seo";
import ContactForm from "./contact-form";

export const metadata: Metadata = MARKETING_METADATA.contact;

type ContactSearchParams = Promise<Partial<Record<"topic" | "subject" | "question", string | string[]>>>;

export default async function ContactPage({ searchParams }: { searchParams: ContactSearchParams }) {
  const { topic, subject, question } = await searchParams;
  const isProject = topic !== "general";
  const initialSubject = typeof subject === "string" ? subject.trim().slice(0, 150) : "";
  const exampleQuestion = isProject && typeof question === "string" ? question.trim().slice(0, 200) : "";
  return (
    <main id="main-content" data-rush className="identity-contact">
      <section className="rush-contact" aria-labelledby="contact-title">
        <div className="rush-contact-photo" aria-hidden="true">
          <Image src="/mecg/rush/chicago-river.jpg" alt="" fill preload sizes="100vw" />
        </div>
        <div className="rush-contact-head">
          <h1 id="contact-title" className="rush-display">
            <span>{isProject ? "Discuss a" : "Contact"}</span>{" "}
            <span className="rush-hot">{isProject ? "project." : "the board."}</span>
          </h1>
          <p>{isProject ? "Tell us what your organization is trying to decide and where a student consulting team could help." : "Ask about joining MECG, membership, or club events."}</p>
        </div>

        <section id="message" className="contact-form-panel rush-contact-form" aria-labelledby="contact-form-title">
          <nav aria-label="Contact topic" className="rush-contact-topics">
            <Link href="/contact#message" aria-current={isProject ? "page" : undefined}>Project inquiry</Link>
            <Link href="/contact?topic=general#message" aria-current={isProject ? undefined : "page"}>General question</Link>
          </nav>
          <h2 id="contact-form-title" className="rush-contact-form-title">{isProject ? "Tell us about your project" : "Send the board a message"}</h2>
          {exampleQuestion ? (
            <div className="rush-contact-question">
              <p>Example question</p>
              <blockquote>{exampleQuestion}</blockquote>
            </div>
          ) : null}
          <ContactForm key={JSON.stringify([isProject, initialSubject])} topic={isProject ? "project" : "general"} initialSubject={isProject ? initialSubject : ""} />
        </section>

        <div className="rush-contact-details">
          <div>
            <h2>What happens next</h2>
            {isProject ? (
              <p>Our consulting team reviews your inquiry and replies by email to discuss fit, timing, and what a useful deliverable would look like. We can discuss confidentiality before you share sensitive details.</p>
            ) : (
              <>
                <p>The board reviews your message and replies by email. You can also email the board directly.</p>
                <a href="mailto:mecg-board@umich.edu">mecg-board@umich.edu</a>
              </>
            )}
          </div>
          <div id="socials">
            <h2>Follow MECG</h2>
            <a href="https://www.instagram.com/mecgmichigan" target="_blank" rel="noreferrer">Instagram <span className="sr-only">opens in a new tab</span></a>
            <a href="https://www.linkedin.com/company/michigan-engineering-consulting-group" target="_blank" rel="noreferrer">LinkedIn <span className="sr-only">opens in a new tab</span></a>
          </div>
          <address>
            <h2>University of Michigan</h2>
            <p>College of Engineering<br />1221 Beal Ave<br />Ann Arbor, MI 48109</p>
          </address>
        </div>
      </section>
    </main>
  );
}
