"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";
import SignOutAction from "@/components/sign-out-action";

const NAV_LINKS = [
  { href: "/work", label: "Client Services" },
  { href: "/team", label: "Our Team" },
  { href: "/contact", label: "Contact Us" },
];

function SignOutControl({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const clerk = useClerk();
  return <SignOutAction className={className} signOut={() => clerk.signOut({ redirectUrl: "/login" })} onComplete={onNavigate} />;
}

// Core 3 removed <SignedIn>/<SignedOut>; its <Show> replacement renders nothing
// until Clerk loads, which would blank the log in link on every prerendered
// marketing page, so read the state directly and default to signed out.
function ClerkAuthControl({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const { isSignedIn } = useAuth();
  if (!isSignedIn) return <Link href="/login" onClick={onNavigate} className={className}>Member Log In</Link>;
  return <SignOutControl className={className} onNavigate={onNavigate} />;
}

// ClerkProvider is only mounted when the publishable key is set (see app/layout.tsx),
// and Clerk hooks throw without it, so fall back to the plain link.
function AuthControl({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim()) {
    return <Link href="/login" onClick={onNavigate} className={className}>Member Log In</Link>;
  }
  return <ClerkAuthControl className={className} onNavigate={onNavigate} />;
}

// Signed-in visitors already have a workspace; /login resolves which one
// (admin, member, applicant) server-side and redirects, so send them there.
function PrimaryAction({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim());
  return clerkConfigured ? <ClerkPrimaryAction className={className} onNavigate={onNavigate} /> : <Link href="/join" aria-current={pathname === "/join" ? "page" : undefined} onClick={onNavigate} className={className}>Join MECG</Link>;
}

function ClerkPrimaryAction({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  return isSignedIn
    // Orange stays reserved for the page's own call to action; a member's way back in is secondary.
    ? <Link href="/login" onClick={onNavigate} className={className.replace("button-primary", "button-secondary")}>My workspace</Link>
    : <Link href="/join" aria-current={pathname === "/join" ? "page" : undefined} onClick={onNavigate} className={className}>Join MECG</Link>;
}

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null);
  const overlay = ["/home", "/join", "/team", "/work", "/contact"].includes(pathname);
  // Over a photo opening the bar stays clear so the photo reads edge to edge; it picks up the glass once the page moves.
  const [scrolled, setScrolled] = useState(false);
  // Read the position before paint so a restored scroll or a route change never flashes the wrong state.
  useLayoutEffect(() => {
    if (!overlay) return;
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [overlay, pathname]);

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
      <div className="site-header-row">
        <Link href="/home" className="flex min-h-11 items-center justify-self-start rounded-sm" aria-label="MECG home" onClick={() => setOpen(false)}>
          <Image src={overlay ? "/logos/mecg-white.svg" : "/logos/mecg-color.svg"} alt="MECG" width={168} height={40} preload className="h-8 w-auto sm:h-9" style={{ width: "auto" }} />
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
        <div className="site-header-actions hidden lg:flex">
          <AuthControl className="site-header-account" />
          <PrimaryAction className="button-primary site-header-action" />
        </div>
        <button
          ref={menuButton}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
          className="site-header-trigger lg:hidden"
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d={open ? "m6 6 12 12M18 6 6 18" : "M4 9h16M4 15h16"} />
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
              <AuthControl className="site-header-account" onNavigate={() => setOpen(false)} />
              <PrimaryAction className="button-primary site-header-action" onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
