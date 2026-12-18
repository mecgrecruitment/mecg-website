"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { isTextEntryTarget } from "./table-logic";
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
export default function CommandMenu({
  destinations,
  applicants = [],
  applicantHref,
  blind = false,
  showTrigger = true,
}: {
  destinations: readonly CommandDestination[];
  applicants?: readonly CommandApplicant[];
  /** Dossier URL containing an `{id}` placeholder. Required when `applicants` is non-empty. */
  applicantHref?: string;
  blind?: boolean;
  /** Draw the visible "Search" button. The shortcuts work either way. */
  showTrigger?: boolean;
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

  const items = useMemo(
    () => filterCommands({ query, destinations, applicants, blind, applicantHref: applicantHref ?? "" }),
    [query, destinations, applicants, blind, applicantHref],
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
        <button type="button" className="ws-command-trigger" onClick={show} aria-keyshortcuts="Control+K Meta+K /" aria-haspopup="dialog">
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
            placeholder={applicants.length ? "Jump to a page or find an applicant…" : "Jump to a page…"}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActive(0); }}
            onKeyDown={onInputKeyDown}
            className="ws-command-input"
          />
          <ul id={listId} role="listbox" aria-label="Results" className="ws-command-list">
            {items.map((item, index) => {
              // A destination starts a group when its group label differs from the previous destination's.
              const previous = items[index - 1];
              const showGroup = item.kind === "destination" ? previous?.kind !== "destination" || previous.hint !== item.hint : previous?.kind !== "applicant";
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
                    <span className="ws-command-kind">{item.kind === "applicant" ? item.hint : "Page"}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="sr-only" role="status" aria-live="polite">
            {items.length === 0 ? "No matches" : `${items.length} ${items.length === 1 ? "result" : "results"}`}
          </p>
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
