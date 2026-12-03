// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Link from "next/link";

export default function PageHandoff({ label, title, href, action }: {
  readonly label: string;
  readonly title: string;
  readonly href: string;
  readonly action: string;
}) {
  return (
    <section className="public-handoff rush-handoff" aria-label={label}>
      <h2 className="rush-display">{title}</h2>
      <Link href={href} className="rush-button">{action} <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg></Link>
    </section>
  );
}
