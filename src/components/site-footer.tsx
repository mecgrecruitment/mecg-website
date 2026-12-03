// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import Link from "next/link";

const FOOTER_LINKS = [
  ["Client Services", "/work"],
  ["Our Team", "/team"],
  ["Join Our Team", "/join"],
  ["Contact Us", "/contact"],
] as const;

export default function SiteFooter() {
  return (
    <footer data-rush data-mecg-surface="brand" className="identity-footer rush-footer">
      {/* Only the home page shows this; the other pages end on their own handoff. */}
      <div className="identity-footer-invitation rush-footer-invite">
        <p className="rush-display">Have a project for us?</p>
        <Link href="/contact#message" className="rush-button">Discuss a project <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg></Link>
      </div>
      <div className="rush-footer-main">
        <div>
          <Link href="/home" aria-label="MECG home" className="rush-footer-logo">
            <Image src="/logos/mecg-white.svg" alt="MECG" width={168} height={40} className="h-10 w-auto" style={{ width: "auto", height: 40 }} />
          </Link>
          <p>Pro bono consulting by University of Michigan students. Open to every major.</p>
        </div>
        <nav aria-label="Footer navigation">
          {FOOTER_LINKS.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <div className="rush-footer-contact">
          <a href="mailto:mecg-board@umich.edu">mecg-board@umich.edu</a>
          <a href="https://www.instagram.com/mecgmichigan" target="_blank" rel="noreferrer">Instagram <span className="sr-only">opens in a new tab</span></a>
          <a href="https://www.linkedin.com/company/michigan-engineering-consulting-group" target="_blank" rel="noreferrer">LinkedIn <span className="sr-only">opens in a new tab</span></a>
        </div>
      </div>
      <p className="rush-footer-base">© 2026 Michigan Engineering Consulting Group · Ann Arbor, Michigan</p>
    </footer>
  );
}
