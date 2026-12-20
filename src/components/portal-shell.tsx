import Image from "next/image";
import Link from "@/components/workspace-link";

export default function PortalShell({
  eyebrow,
  title,
  description,
  children,
  centered = false,
  compact = false,
  workspace = false,
  headerAction,
  heroExtra,
  heroPhoto,
}: {
  eyebrow?: string;
  description?: string;
  children: React.ReactNode;
  centered?: boolean;
  workspace?: boolean;
  headerAction?: React.ReactNode;
  heroExtra?: React.ReactNode;
  heroPhoto?: { src: string; alt: string };
} & ({ compact: true; workspace?: false; title?: string } | { compact?: false; title: string })) {
  if (workspace) {
    return (
      <main className="applicant-shell">
        <header className="applicant-topbar">
          <Link href="/home" className="workspace-wordmark" aria-label="MECG home">
            <Image src="/logos/mecg-color.svg" alt="MECG" width={150} height={45} style={{ width: "auto" }} />
          </Link>
          <nav aria-label="Applicant navigation">
            <a href="#current-application">My application</a>
            <a href="#applicant-schedule">Schedule</a>
            <Link href="/home">Public site</Link>
          </nav>
          {headerAction}
        </header>
        <div className="applicant-hero" data-photo={heroPhoto ? "true" : undefined}>
          <div className="applicant-page-heading">
            <div className="applicant-hero-copy">
              {eyebrow && <p>{eyebrow}</p>}
              <h1>{title}</h1>
              {description && <p>{description}</p>}
              {heroPhoto && heroExtra}
            </div>
            {heroPhoto
              ? <div className="applicant-hero-photo"><Image src={heroPhoto.src} alt={heroPhoto.alt} fill preload sizes="(max-width: 900px) 100vw, 480px" /></div>
              : heroExtra}
          </div>
        </div>
        <div className="applicant-page-content">{children}</div>
      </main>
    );
  }

  // Sign-in: the form on the left, a real club photo on the right from laptop width up.
  if (compact) {
    return (
      <main className="identity-portal portal-split min-h-dvh bg-public-ground text-mecg-navy">
        <section className="portal-split-form">
          <header className="portal-split-head">
            <Link href="/home" className="flex min-h-11 items-center rounded-sm" aria-label="MECG home">
              <Image src="/logos/mecg-color.svg" alt="MECG" width={150} height={45} preload className="h-9 w-auto" style={{ width: "auto" }} />
            </Link>
            <Link href="/home" className="flex min-h-11 items-center text-sm text-muted transition-colors duration-150 hover:text-mecg-blue">Back to site</Link>
          </header>
          <div className="portal-split-body">
            {eyebrow && <p className="mb-3 text-sm font-semibold text-mecg-orange-ink">{eyebrow}</p>}
            {title && <h1 className="portal-split-title mb-5 text-balance">{title}</h1>}
            {description && <p className="mt-3 max-w-md text-pretty text-lg leading-7 text-muted">{description}</p>}
            {children}
          </div>
        </section>
        <div className="portal-split-photo">
          <figure className="portal-split-print">
            <Image
              src="/mecg/chapter-presentation-2026.jpeg"
              alt="MECG members standing together in front of their presentation slides"
              width={2048}
              height={1536}
              sizes="(min-width: 1600px) 736px, (min-width: 1024px) 45vw, 1px"
            />
            <figcaption>MECG final presentations</figcaption>
          </figure>
        </div>
      </main>
    );
  }

  return (
    <main className="identity-portal min-h-dvh bg-public-ground text-mecg-navy">
      <header className={`border-b border-public-rule bg-public-ground/95 ${compact ? "px-5 py-3 sm:px-8" : "px-6 py-3 sm:px-10"}`}>
        <div className={`mx-auto flex max-w-6xl items-center justify-between gap-4 ${compact ? "min-h-12" : "min-h-14"}`}>
          <Link href="/home" className="flex min-h-11 items-center rounded-sm" aria-label="MECG home">
            <Image src="/logos/mecg-color.svg" alt="MECG" width={150} height={45} preload className={`${compact ? "h-9" : "h-10"} w-auto`} style={{ width: "auto" }} />
          </Link>
          <Link href="/home" className="flex min-h-11 items-center text-base text-muted transition-colors duration-150 hover:text-mecg-blue">
            Back to site
          </Link>
        </div>
      </header>

      <section className={`flex justify-center ${centered && !compact ? "min-h-[calc(100dvh-5rem)] items-center px-6 py-12 sm:px-10" : "items-start px-5 py-10 sm:px-8 sm:py-14 lg:py-16"}`}>
        <div className={`w-full ${compact ? "max-w-md text-left" : "max-w-xl text-center"}`}>
          {eyebrow && <p className="text-sm font-semibold text-mecg-blue">{eyebrow}</p>}
          <h1 className={`${compact ? "mt-3 text-4xl sm:text-[2.5rem]" : "mt-3 text-[40px] sm:text-[52px]"} text-balance font-semibold leading-[1.05] tracking-display`}>{title}</h1>
          {description && <p className={`${compact ? "mt-3 max-w-md leading-6" : "mx-auto mt-4 max-w-lg leading-7"} text-pretty text-lg text-muted`}>{description}</p>}
          <div className={compact ? "mt-7 border-t border-public-rule pt-7 text-left" : "mt-8 rounded-xl border border-public-rule bg-white p-6 text-left shadow-lift sm:p-8"}>
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}
