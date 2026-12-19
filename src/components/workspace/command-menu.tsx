"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { isTextEntryTarget } from "./table-logic";
import type { CommandApplicantsPayload } from "./command-applicants-payload";
import {
  filterCommands,
  moveActive,
  opensCommandMenu,
  type CommandApplicant,
  type CommandDestination,
  type CommandItem,
} from "./command-logic";

/**
 * ⌘K / Ctrl+K (and "/" when not typing) opens a searchable list of where an
 * operator can go and which applicants match. Built on the native <dialog>
 * for the focus trap and inert page, with the ARIA combobox/listbox pattern
 * inside: focus stays in the input and the active option is announced through
 * aria-activedescendant.
 *
 * Data is resolved on the server so the client never holds what the viewer may
 * not see: `destinations` is already role-gated (see commandDestinations) and
 * `applicants` already carries applicant codes instead of names for blind viewers.
 */
// Applicants read when the menu opens stay good this long; reopening sooner reuses them.
const APPLICANTS_FRESH_MS = 60_000;

const NO_APPLICANTS: readonly CommandApplicant[] = [];
const NO_ACTIONS: readonly CommandDestination[] = [];

export default function CommandMenu({
  destinations,
  actions = NO_ACTIONS,
  applicants: suppliedApplicants = NO_APPLICANTS,
  loadApplicants,
  applicantsKey = "",
  applicantHref,
  blind: suppliedBlind = false,
  showTrigger = true,
  triggerClassName = "ws-command-trigger",
}: {
  destinations: readonly CommandDestination[];
  /** Navigation-only shortcuts, listed first. Never writes. */
  actions?: readonly CommandDestination[];
  /** Applicants known when the page rendered. Ignored when `loadApplicants` is given. */
  applicants?: readonly CommandApplicant[];
  /**
   * Reads the viewer's permitted applicants from the server when the menu opens, so no page
   * pays for the list until someone searches. `applicantsKey` names what it was read for
   * (the cohort); a different key discards the previous result.
   */
  loadApplicants?: () => Promise<CommandApplicantsPayload>;
  applicantsKey?: string;
  /** Dossier URL containing an `{id}` placeholder. Required when `applicants` is non-empty. */
  applicantHref?: string;
  blind?: boolean;
  /** Draw the visible "Search" button. The shortcuts work either way. */
  showTrigger?: boolean;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;
  const [remote, setRemote] = useState<{ key: string; payload: CommandApplicantsPayload } | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error">("idle");
  const loadToken = useRef(0);
  const pendingKey = useRef<string | null>(null);
  const completedRead = useRef<{ key: string; at: number } | null>(null);
  const remoteForKey = remote && remote.key === applicantsKey ? remote.payload : null;
  const applicants = loadApplicants ? remoteForKey?.applicants ?? NO_APPLICANTS : suppliedApplicants;
  const blind = loadApplicants ? remoteForKey?.blind ?? true : suppliedBlind;

  const items = useMemo(
    () => filterCommands({ query, destinations, actions, applicants, blind, applicantHref: applicantHref ?? "" }),
    [query, destinations, actions, applicants, blind, applicantHref],
  );
  const activeIndex = items.length ? Math.min(active, items.length - 1) : -1;

  function show() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    setOpen(true);
    dialog.showModal();
    inputRef.current?.focus();
    const cached = completedRead.current;
    const fresh = cached && cached.key === applicantsKey && Date.now() - cached.at < APPLICANTS_FRESH_MS;
    // Reopening while the first read is still in flight must not start a second one.
    if (loadApplicants && !fresh && pendingKey.current !== applicantsKey) {
      const token = ++loadToken.current;
      const key = applicantsKey;
      pendingKey.current = key;
      setLoadState("loading");
      loadApplicants().then(
        (payload) => {
          if (token !== loadToken.current) return;
          // A shortcut can reopen the dialog before React renders the response.
          completedRead.current = { key, at: Date.now() };
          pendingKey.current = null;
          setRemote({ key, payload });
          setLoadState("idle");
        },
        () => { if (token === loadToken.current) { pendingKey.current = null; setLoadState("error"); } },
      );
    }
  }

  function hide() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setOpen(false);
    const target = opener.current;
    opener.current = null;
    if (target?.isConnected) target.focus();
  }

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const typing = event.target instanceof HTMLElement && isTextEntryTarget(event.target);
      // Another modal (confirm dialog, inspector sheet) owns the keyboard until it closes.
      if (document.querySelector("dialog[open]:not([data-command-menu])")) return;
      if (!opensCommandMenu(event, typing)) return;
      event.preventDefault();
      show();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (open && activeIndex >= 0) document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: "nearest" });
    // optionId derives from listId, which is stable for the component's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIndex]);

  function choose(item: CommandItem) {
    // Navigate first so the destination's own focus handling wins over restoring the opener.
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setOpen(false);
    opener.current = null;
    router.push(item.href);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || (event.ctrlKey && event.key.toLowerCase() === "n")) {
      event.preventDefault();
      setActive(moveActive(activeIndex, 1, items.length));
    } else if (event.key === "ArrowUp" || (event.ctrlKey && event.key.toLowerCase() === "p")) {
      event.preventDefault();
      setActive(moveActive(activeIndex, -1, items.length));
    } else if (event.key === "Home" && items.length) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && items.length) {
      event.preventDefault();
      setActive(items.length - 1);
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      choose(items[activeIndex]);
    }
  }

  return (
    <>
      {showTrigger && (
        <button type="button" className={triggerClassName} onClick={show} aria-keyshortcuts="Control+K Meta+K /" aria-haspopup="dialog">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="5.75" />
            <path d="m15 15 4 4" strokeLinecap="round" />
          </svg>
          <span>Search or jump to…</span>
          <kbd aria-hidden="true">⌘K</kbd>
        </button>
      )}
      <dialog
        ref={dialogRef}
        data-command-menu=""
        aria-label="Command menu"
        className="ws-command"
        onCancel={(event) => { event.preventDefault(); hide(); }}
        onClick={(event) => { if (event.target === event.currentTarget) hide(); }}
      >
        <div className="ws-command-body">
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            aria-autocomplete="list"
            aria-label="Search destinations and applicants"
            autoComplete="off"
            spellCheck={false}
            placeholder={applicants.length || loadApplicants ? "Jump to a page or find an applicant…" : "Jump to a page…"}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActive(0); }}
            onKeyDown={onInputKeyDown}
            className="ws-command-input"
          />
          <ul id={listId} role="listbox" aria-label="Results" className="ws-command-list">
            {items.map((item, index) => {
              // A destination starts a group when its group label differs from the previous destination's.
              const previous = items[index - 1];
              const showGroup = item.kind === "applicant" ? previous?.kind !== "applicant" : previous?.kind !== item.kind || previous.hint !== item.hint;
              return (
                <li key={item.id} role="presentation">
                  {showGroup && <p className="ws-command-group" aria-hidden="true">{item.kind === "applicant" ? "Applicants" : item.hint}</p>}
                  <div
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === activeIndex}
                    data-active={index === activeIndex ? "" : undefined}
                    className="ws-command-option"
                    onMouseMove={() => { if (index !== activeIndex) setActive(index); }}
                    onClick={() => choose(item)}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="ws-command-kind">{item.kind === "applicant" ? item.hint : item.kind === "action" ? "Action" : "Page"}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="sr-only" role="status" aria-live="polite">
            {loadState === "loading" ? "Loading applicants. " : ""}
            {items.length === 0 ? "No matches" : `${items.length} ${items.length === 1 ? "result" : "results"}`}
          </p>
          {loadState === "loading" && query.trim() && <p className="ws-command-empty" aria-hidden="true">Loading applicants…</p>}
          {loadState === "error" && <p className="ws-command-empty" role="alert">Applicants could not be loaded. Pages and actions still work.</p>}
          {items.length === 0 && <p className="ws-command-empty">Nothing matches “{query.trim()}”. Try a page name{applicants.length ? ", an applicant's name or contact" : ""}.</p>}
          {!query.trim() && applicants.length > 0 && <p className="ws-command-empty">Type a name{blind ? " or applicant code" : ", email or uniqname"} to find an applicant.</p>}
          <p className="ws-command-footer" aria-hidden="true">
            <span><kbd>↑</kbd> <kbd>↓</kbd> move</span>
            <span><kbd>Enter</kbd> open</span>
            <span><kbd>Esc</kbd> close</span>
          </p>
        </div>
      </dialog>
    </>
  );
}
