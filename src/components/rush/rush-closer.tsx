// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import Link from "next/link";

export function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>; }

// The closing ask on the public pages: one big line on the deep ground, a short status or
// promise, the page's main action, and a quieter link onward. With a photo it becomes a
// full-screen end card: the line sits over the lower, darkened part of the picture.
export default function RushCloser({ title = "See you at rush.", status, action, secondary, photo }: {
  title?: string;
  status?: string;
  action: { href: string; label: string };
  secondary?: { href: string; label: string };
  photo?: { src: string; alt: string; position?: string };
}) {
  return (
    <section className="rush-closer" data-photo={photo ? "" : undefined} aria-labelledby="closer-title">
      {photo ? <div className="rush-closer-photo"><Image src={photo.src} alt={photo.alt} fill sizes="100vw" style={photo.position ? { objectPosition: photo.position } : undefined} /></div> : null}
      <h2 id="closer-title" className="rush-display" data-long={title.length > 18 ? "" : undefined}>{title}</h2>
      <div className="rush-closer-side">
        {status ? <p>{status}</p> : null}
        <div className="rush-row">
          <Link href={action.href} className="rush-button">{action.label} <Arrow /></Link>
          {secondary ? <Link href={secondary.href} className="rush-link">{secondary.label}</Link> : null}
        </div>
      </div>
    </section>
  );
}
