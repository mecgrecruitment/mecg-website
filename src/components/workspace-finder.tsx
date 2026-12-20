"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "@/components/workspace-link";
import { findWorkspacePages, type WorkspaceGroup } from "@/lib/workspace-navigation";
import NavigationIcon from "./navigation-icon";

function SearchIcon() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
  </svg>;
}

export default function WorkspaceFinder({ groups, cycle, onNavigate }: {
  groups: readonly WorkspaceGroup[];
  cycle: string;
  onNavigate: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [showResults, setShowResults] = useState(false);
  const pages = showResults ? findWorkspacePages(groups, query) : [];

  function open() {
    if (!dialog.current || document.querySelector("dialog[open]")) return;
    setQuery("");
    setShowResults(true);
    dialog.current.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || event.repeat) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable],dialog")) return;
      event.preventDefault();
      open();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  function move(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>("a[href]"));
    if (!links.length) return;
    if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault();
      links[0].click();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const active = links.findIndex((link) => link === document.activeElement);
    const next = active + (event.key === "ArrowDown" ? 1 : -1);
    if (active === -1 && event.key === "ArrowUp") links.at(-1)?.focus();
    else (links[next] ?? input.current)?.focus();
  }

  return <>
    <button ref={trigger} type="button" className="workspace-find" onClick={open}
      aria-label="Find a page" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
      <SearchIcon /><span>Find a page</span><kbd aria-hidden="true">Ctrl K</kbd>
    </button>
    <dialog ref={dialog} className="workspace-finder" aria-label="Find a workspace page"
      onKeyDown={move} onClose={() => {
        setShowResults(false);
        if (document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
      }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div>
        <div className="workspace-finder-input">
          <SearchIcon />
          <input ref={input} type="text" role="searchbox" aria-label="Find a page" autoComplete="off"
            value={query} placeholder="Search pages and tools" onChange={(event) => setQuery(event.target.value)} />
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close page finder">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7"><path d="m4 4 12 12 M16 4 4 16" /></svg>
          </button>
        </div>
        <div className="workspace-finder-meta">
          <span>{cycle}</span>
          <span role="status">{pages.length} {pages.length === 1 ? "page" : "pages"}</span>
        </div>
        <nav aria-label="Matching pages">
          {pages.map(({ href, label, group }) => <Link key={href} href={href} prefetch={false} onClick={() => {
            dialog.current?.close();
            onNavigate();
          }}>
            <NavigationIcon href={href} /><span>{label}</span><small>{group}</small>
          </Link>)}
          {!pages.length && <p>No pages match. <button type="button" onClick={() => { setQuery(""); input.current?.focus(); }}>Clear search</button></p>}
        </nav>
      </div>
    </dialog>
  </>;
}
