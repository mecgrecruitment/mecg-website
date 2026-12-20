"use client";

import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { initials } from "@/lib/initials";
import type { WorkspaceGroup, WorkspaceNavLink } from "@/lib/workspace-navigation";
import Link from "./workspace-link";
import NavigationIcon from "./navigation-icon";
import WorkspaceFinder from "./workspace-finder";

export default function WorkspaceSidebar({ current, home, groups, cycle, account, role, switcher, signOut }: {
  current: string;
  home: string;
  groups: readonly WorkspaceGroup[];
  cycle: string;
  account: string;
  role: string;
  switcher?: ReactNode;
  signOut: ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locationKey = pathname + "?" + searchParams.toString();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const open = openPath === locationKey;
  const currentPath = current.split(/[?#]/, 1)[0];
  const personal: WorkspaceNavLink = [home, "My work"];

  useEffect(() => {
    const list = nav.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active || !list.clientHeight) return;
    // Only the navigation may scroll here. The account joins the scrolling
    // area on short displays and when larger text needs the extra room.
    const scroller = [list, list.parentElement, list.closest("aside")].find(
      (node) => node && getComputedStyle(node).overflowY === "auto" && node.scrollHeight > node.clientHeight,
    );
    if (!scroller) return;
    const rect = active.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    if (rect.bottom > frame.bottom) scroller.scrollTop += rect.bottom - frame.bottom + 8;
    else if (rect.top < frame.top) scroller.scrollTop -= frame.top - rect.top + 8;
  }, [currentPath, open]);

  useEffect(() => {
    if (!openPath || openPath === locationKey) return;
    // Cohort switches and browser history can change the URL without a
    // sidebar link click. Return focus when the open controls disappear.
    const frame = requestAnimationFrame(() => {
      setOpenPath(null);
      toggle.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [locationKey, openPath]);

  useEffect(() => {
    if (!open) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) {
        setOpenPath(null);
        toggle.current?.focus();
      }
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  function closeMenu() {
    if (open) {
      setOpenPath(null);
      toggle.current?.focus({ preventScroll: true });
    }
  }
  function isCurrent([href]: WorkspaceNavLink) {
    return href.split(/[?#]/, 1)[0] === currentPath;
  }
  const hasActiveGroup = groups.some(({ links }) => links.some(isCurrent));
  function pageLink(link: WorkspaceNavLink) {
    const [href, label] = link;
    return <Link key={href} href={href} onClick={closeMenu} aria-current={isCurrent(link) ? "page" : undefined} className="workspace-sidebar-link">
      <NavigationIcon href={href} /><span>{label}</span>
    </Link>;
  }

  return <aside className="workspace-sidebar" data-open={open} aria-label="Workspace navigation">
    <div className="workspace-sidebar-brand">
      <Link href="/home" aria-label="MECG home" className="workspace-wordmark">
        <Image src="/logos/mecg-white.svg" alt="MECG" width={120} height={36} />
      </Link>
      <WorkspaceFinder key={locationKey} groups={[{ label: "Personal", links: [personal] }, ...groups]} cycle={cycle} onNavigate={closeMenu} />
      <button ref={toggle} type="button" className="workspace-menu-toggle" aria-expanded={open}
        aria-controls="workspace-sidebar-content" onClick={() => setOpenPath(open ? null : locationKey)}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d={open ? "m4 4 12 12 M16 4 4 16" : "M2 5h16 M2 10h16 M2 15h16"} />
        </svg>
        {open ? "Close menu" : "Menu"}
      </button>
    </div>
    <div className="workspace-sidebar-body" id="workspace-sidebar-content">
      <nav ref={nav} aria-label="Workspace" className="workspace-sidebar-groups">
        {switcher ? <div className="workspace-cohort">{switcher}</div> : <p className="workspace-brand-caption">{cycle}</p>}
        {pageLink(personal)}
        {groups.map(({ label, links }) => {
          const active = links.some(isCurrent);
          const expanded = active || groups.length === 1 || (!hasActiveGroup
            && label === (currentPath.startsWith("/admin") ? "Recruitment" : "My assignments"));
          return <details className="workspace-sidebar-group" key={label + currentPath} open={expanded}>
            <summary>
              {label}
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="m4 6 4 4 4-4" />
              </svg>
            </summary>
            {links.map(pageLink)}
          </details>;
        })}
      </nav>
      <div className="workspace-sidebar-account">
        <span className="workspace-account-avatar" aria-hidden="true">{initials(account)}</span>
        <div><p>{account}</p><span>{role}</span></div>
        <div className="workspace-account-actions"><Link href="/home" aria-label="Back to public site">Public site <span aria-hidden="true">↗</span></Link>{signOut}</div>
      </div>
    </div>
  </aside>;
}
