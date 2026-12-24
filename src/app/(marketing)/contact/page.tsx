// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Image from "next/image";
import { MARKETING_METADATA } from "@/lib/seo";
import { BOARD } from "@/lib/site-content";
import ContactForm from "./contact-form";

export const metadata: Metadata = MARKETING_METADATA.contact;

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ subject?: string | string[]; question?: string | string[] }> }) {
  const { subject, question } = await searchParams;
  const initialSubject = typeof subject === "string" ? subject.trim().slice(0, 150) : "";
  const exampleQuestion = typeof question === "string" ? question.trim().slice(0, 200) : "";
  const initialMessage = exampleQuestion ? `Example question we started from: ${exampleQuestion}\n\n` : "";
  return (
    <main id="main-content" data-rush className="identity-contact">
      <section className="rush-contact" aria-labelledby="contact-title">
        <div className="rush-contact-head">
          <h1 id="contact-title" className="rush-display"><span>Get in</span>{" "}<span className="rush-hot">touch.</span></h1>
          <p>Ask about a project or about joining. We reply by email.</p>
          <a href="mailto:mecg-board@umich.edu" className="rush-link">mecg-board@umich.edu</a>
        </div>

        <div id="message" className="contact-form-panel rush-contact-form">
          <h2 className="sr-only">Send us a message</h2>
          {exampleQuestion ? (
            <div className="rush-contact-question">
              <p>Your question{initialSubject ? ` · ${initialSubject.replace(/ project inquiry$/, "")}` : ""}</p>
              <p className="rush-display">{exampleQuestion}</p>
            </div>
          ) : null}
          <ContactForm initialSubject={initialSubject} initialMessage={initialMessage} />
        </div>

        <div className="rush-contact-details">
          <div>
            <span className="rush-contact-board" aria-hidden="true">{BOARD.map(({ name, portrait }) => <Image key={name} src={portrait} alt="" width={56} height={56} unoptimized />)}</span>
            <h2>What happens next</h2>
            <p>The board reads your message and replies by email. For a project, the first conversation covers fit, timing, and what a useful answer would look like. You can also discuss confidentiality before scoping the project.</p>
          </div>
        </div>
        <div className="rush-contact-links">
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
