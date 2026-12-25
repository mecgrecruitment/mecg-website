"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import SignOutAction from "@/components/sign-out-action";

type AccountSession = ComponentType<{ onSession: (signOut: (() => Promise<void>) | null) => void }>;
const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim());

const NAV_LINKS = [
  { href: "/work", label: "Client Services" },
  { href: "/team", label: "Our Team" },
  { href: "/contact", label: "Contact Us" },
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [AccountSession, setAccountSession] = useState<AccountSession | null>(null);
  const accountRequested = useRef(false);
  const [signOut, setSignOut] = useState<(() => Promise<void>) | null>(null);
  const accountFocus = useRef<HTMLElement | null>(null);
  const updateSession = useCallback((action: (() => Promise<void>) | null) => {
    const active = document.activeElement;
    if (action && active instanceof HTMLElement && active.matches("a.site-header-account")) {
      accountFocus.current = active.parentElement;
    }
    setSignOut(() => action);
  }, []);
  useLayoutEffect(() => {
    if (signOut && document.activeElement === document.body) {
      accountFocus.current?.querySelector<HTMLButtonElement>("button.site-header-account")?.focus();
    }
    accountFocus.current = null;
  }, [signOut]);
  // Set the loaded component directly. Revealing it through Suspense starts the page's view
  // transition, and a Tab pressed during that transition loses the visitor's place in a form.
  const requestAccount = () => {
    if (!clerkConfigured || accountRequested.current) return;
    accountRequested.current = true;
    import("./public-account-session").then(
      (module) => setAccountSession(() => module.default),
      () => { accountRequested.current = false; },
    );
  };
  const pathname = usePathname();
  const segment = useSelectedLayoutSegment();
  const menuButton = useRef<HTMLButtonElement>(null);
  // Vercel can prerender the root with an /index pathname. The marketing layout’s root has no child segment.
  const overlay = segment === null || ["/home", "/join", "/team", "/work", "/contact"].includes(pathname);
  // Over a photo opening the bar stays clear so the photo reads edge to edge; it picks up the glass once the page moves.
  const [scrolled, setScrolled] = useState(false);
  // Read restored scroll before paint to avoid flashing the wrong header state.
  useLayoutEffect(() => {
    if (!overlay) return;
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [overlay, pathname]);

  // Open account routes in a new document so Clerk starts with the account layout’s configuration.
  function openAccount(event: { preventDefault: () => void }) {
    event.preventDefault();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- The account route needs a fresh Clerk runtime.
    window.location.assign("/login");
  }

  function accountActions(onNavigate?: () => void) {
    return (
      <>
        {signOut
          ? <SignOutAction className="site-header-account" signOut={signOut} onComplete={onNavigate} />
          : <Link href="/login" prefetch={false} onNavigate={openAccount} className="site-header-account">Member Log In</Link>}
        {signOut
          ? <Link href="/login" prefetch={false} onNavigate={openAccount} className="button-secondary site-header-action">My workspace</Link>
          : <Link href="/join" onClick={onNavigate} aria-current={pathname === "/join" ? "page" : undefined} className="button-primary site-header-action">
              Join MECG
              <svg aria-hidden="true" className="site-header-action-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h9m-4-4 4 4-4 4" />
              </svg>
            </Link>}
      </>
    );
  }

  return (
    <header
      data-overlay={overlay ? "true" : undefined}
      data-scrolled={overlay && scrolled ? "true" : undefined}
      data-menu-open={open ? "true" : undefined}
      className="identity-header sticky top-0 z-50"
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      {AccountSession && <AccountSession onSession={updateSession} />}
      <div className="site-header-row">
        <Link href="/home" className="site-header-brand" aria-label="MECG home" onClick={() => setOpen(false)}>
          <Image src={overlay ? "/logos/mecg-white.svg" : "/logos/mecg-color.svg"} alt="" width={120} height={36} preload />
        </Link>
        <nav aria-label="Main navigation" className="site-header-links hidden lg:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={(pathname === href || pathname.startsWith(`${href}/`)) ? "page" : undefined}
              className="site-header-link"
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="site-header-actions hidden lg:flex" onPointerEnter={requestAccount} onFocus={requestAccount}>
          {accountActions()}
        </div>
        <button
          ref={menuButton}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => {
            if (!open) requestAccount();
            setOpen(!open);
          }}
          className="site-header-trigger lg:hidden"
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d={open ? "m6 6 12 12M18 6 6 18" : "M4 9h16M8 15h12"} />
          </svg>
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Mobile navigation" className="site-header-mobile lg:hidden">
          <div className="site-header-mobile-inner">
            {NAV_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={(pathname === href || pathname.startsWith(`${href}/`)) ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="site-header-link"
              >
                {label}
              </Link>
            ))}
            <div className="site-header-mobile-actions">
              {accountActions(() => setOpen(false))}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
