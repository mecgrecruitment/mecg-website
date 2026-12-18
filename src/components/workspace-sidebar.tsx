"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import Link from "@/components/workspace-link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { WorkspaceNavLink } from "@/lib/workspace-navigation";

type Group = { label: string; links: readonly WorkspaceNavLink[] };

function NavigationIcon({ href }: { href: string }) {
  const path = href.split(/[?#]/, 1)[0];
  const d = path === "/member" ? "M4 5h16v14H4z M4 10h16 M9 10v9"
    : path === "/admin" ? "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z"
    : path.includes("screening") ? "M6 3h9l4 4v14H6z M10 11h5 M10 15h5 M14 3v5h5"
    : path.includes("rounds") || path.includes("event") ? "M4 6h16v15H4z M8 3v6 M16 3v6 M4 11h16"
    : path.includes("hash") ? "M5 4h14v17H5z M8 9l2 2 5-5 M9 16h6"
    : path.includes("messages") ? "M3 5h18v14H3z M3 6l9 7 9-7"
    : path.includes("people") || path.includes("refer") ? "M16 21v-3a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v3 M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M17 8h5 M19.5 5.5v5"
    : path.includes("settings") || path.includes("operations") ? "M4 7h16 M4 17h16 M8 4v6 M16 14v6"
    : path.includes("/links") ? "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
    : path.includes("speed-dating") ? "M3 5h11v8H7l-4 3z M10 16h7l4 3V10h-4"
    : path.includes("group-case") ? "M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M5 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M19 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M3 21v-2a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2"
    : path.includes("projects") ? "M3 8h18v12H3z M8 8V5h8v3 M3 13h18"
    : path.includes("audit") ? "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 7v5l3 2"
    : path.includes("benefits") ? "M4 11h16v10H4z M3 7h18v4H3z M12 7v14 M12 7c-2-4-6-3-6 0 M12 7c2-4 6-3 6 0"
    : path.includes("/member/budget") ? "M6 3h12v16l-2-1-2 1-2-1-2 1-2-1-2 1V3z M9 7h6 M9 11h6 M9 15h3"
    : path.includes("resources") ? "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5 M8 7h7"
    : path.includes("applications") || path.includes("review") ? "M4 4h16v6H4z M4 14h16v6H4z M8 7h4 M8 17h4"
    : "M5 4h14v17H5z M9 8h6 M9 12h6 M9 16h4";
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

// `current` marks a link by its path. A page that shares its path with another
// link (the applicant roster is a section of Home) passes the exact `currentHref`.
export default function WorkspaceSidebar({ current, currentHref, groups, cycle, account, search, switcher, signOut }: {
  current?: string; currentHref?: string | null; groups: readonly Group[]; cycle: string; account: string; search?: ReactNode; switcher?: ReactNode; signOut: ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locationKey = `${pathname}?${searchParams.toString()}`;
  const [openPath, setOpenPath] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openPath === locationKey;
  const previouslyOpen = useRef(false);
  useEffect(() => {
    if (previouslyOpen.current && !open && window.matchMedia("(max-width: 1023px)").matches) toggle.current?.focus({ preventScroll: true });
    previouslyOpen.current = open;
  }, [open]);
  const currentPath = current?.split(/[?#]/, 1)[0];
  // A long list scrolls inside the rail; keep the current page in view.
  const groupsRef = useRef<HTMLElement>(null);
  useEffect(() => { groupsRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }, [pathname, currentHref, currentPath]);
  // On a phone the links exist on screen only once the menu opens, and a tap gives
  // hover prefetch no head start, so an open menu loads its pages in full.
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpenPath(null); toggle.current?.focus(); } };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return <aside className="workspace-sidebar" data-open={open} aria-label="Workspace navigation">
    <div className="workspace-sidebar-brand">
      <Link href="/home" aria-label="MECG home" className="workspace-wordmark"><Image src="/logos/mecg-color.svg" alt="MECG" width={128} height={38} priority style={{ width: 128, height: "auto" }} /></Link>
      <span className="workspace-brand-caption">{switcher ? "Recruitment workspace" : cycle}</span>
      <button ref={toggle} type="button" className="workspace-menu-toggle" aria-expanded={open} aria-controls="workspace-sidebar-content" onClick={() => setOpenPath(open ? null : locationKey)}>{open ? "Close menu" : "Menu"}</button>
    </div>
    <div className="workspace-sidebar-body" id="workspace-sidebar-content">
      {search && <div className="workspace-search-slot">{search}</div>}
      {switcher && <div className="workspace-cohort">{switcher}</div>}
      <nav ref={groupsRef} aria-label="Workspace" className="workspace-sidebar-groups">
        {groups.filter(group => group.links.length).map(group => <div key={group.label} className="workspace-sidebar-group"><p>{group.label}</p>{group.links.map(([href, label]) => {
          const selected = currentHref !== undefined ? href === currentHref : href.split(/[?#]/, 1)[0] === currentPath;
          return <Link key={href} href={href} prefetch={open || undefined} onClick={() => setOpenPath(null)} aria-current={selected ? "page" : undefined} className="workspace-sidebar-link"><NavigationIcon href={href} /><span>{label}</span>{selected && <span className="workspace-current-mark" aria-hidden="true" />}</Link>;
        })}</div>)}
      </nav>
      <div className="workspace-sidebar-account"><span className="workspace-account-avatar" aria-hidden="true">{account.trim().charAt(0)}</span><div><p>{account}</p><Link href="/home">Back to public site</Link></div>{signOut}</div>
    </div>
  </aside>;
}
