"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

import { useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isTextEntryTarget } from "./table-logic";

/** Width at which the panel docks beside the list. Below it, the panel is a full-screen sheet. */
export const INSPECTOR_DOCK_QUERY = "(min-width: 1100px)";

function subscribeToDock(callback: () => void) {
  const query = window.matchMedia(INSPECTOR_DOCK_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

// Portals need the document; the server and the first client render both return null.
const subscribeNever = () => () => {};

function useDocked() {
  return useSyncExternalStore(
    subscribeToDock,
    () => window.matchMedia(INSPECTOR_DOCK_QUERY).matches,
    () => true,
  );
}

const FOCUSABLE = "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";

/**
 * Right-hand preview of the object a list row stands for, so the list stays on
 * screen while an operator reads. The caller owns the open state (usually the
 * `?inspect=<id>` URL param) and must restore row focus in `onClose`.
 *
 * - Docked (wide screens): a non-modal complementary region beside the list.
 *   `body[data-inspector-open]` lets page CSS reclaim width for it.
 * - Sheet (narrow screens): a full-screen modal dialog with a Tab trap.
 * - Esc closes in both. J/K inside the panel call `onNext`/`onPrev`.
 * - Focus moves into the panel when it opens; it does not move when the caller
 *   swaps the object (prev/next, list follow-focus), so keyboard flow survives.
 */
export default function Inspector({
  open,
  onClose,
  label,
  eyebrow,
  title,
  subtitle,
  position,
  onPrev,
  onNext,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the region, e.g. "Applicant preview". */
  label: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** "3 of 154" style text between the prev/next buttons. */
  position?: string;
  onPrev?: (() => void) | null;
  onNext?: (() => void) | null;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const docked = useDocked();
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!open) return;
    document.body.dataset.inspectorOpen = "";
    return () => { delete document.body.dataset.inspectorOpen; };
  }, [open]);

  useEffect(() => {
    if (!open || docked) return;
    document.body.dataset.inspectorModal = "";
    return () => { delete document.body.dataset.inspectorModal; };
  }, [open, docked]);

  // Move focus in once per opening, not on every object swap.
  // `mounted` matters for a deep link: the panel exists only after hydration, so focus
  // has to wait for it rather than run while the ref is still empty.
  useEffect(() => {
    if (open && mounted) panelRef.current?.focus({ preventScroll: true });
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // A modal dialog (confirm, command menu) owns Esc while it is up.
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open || !mounted) return null;

  function onPanelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Tab" && !docked && panelRef.current) {
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panelRef.current.contains(active)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && (active === first || active === panelRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
      return;
    }
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTextEntryTarget(event.target as HTMLElement)) return;
    if ((event.key === "j" || event.key === "J") && onNext) { event.preventDefault(); onNext(); }
    else if ((event.key === "k" || event.key === "K") && onPrev) { event.preventDefault(); onPrev(); }
  }

  const modalProps = docked ? {} : { role: "dialog", "aria-modal": true } as const;

  return createPortal(
    <>
      {!docked && <div className="ws-inspector-scrim" aria-hidden="true" onClick={onClose} />}
      <aside
        ref={panelRef}
        tabIndex={-1}
        aria-label={label}
        data-docked={docked ? "" : undefined}
        className="ws-inspector"
        onKeyDown={onPanelKeyDown}
        {...modalProps}
      >
        <header className="ws-inspector-header">
          <div className="min-w-0">
            {eyebrow && <p className="text-xs font-semibold text-muted">{eyebrow}</p>}
            <h2 className="break-words text-balance text-base font-semibold text-mecg-navy">{title}</h2>
            {subtitle && <p className="mt-1 break-words text-xs text-muted">{subtitle}</p>}
          </div>
          <button type="button" className="ws-icon-button" onClick={onClose} aria-label={`Close ${label.toLowerCase()}`} aria-keyshortcuts="Escape">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9" /></svg>
          </button>
        </header>
        {(onPrev !== undefined || onNext !== undefined) && (
          <nav className="ws-inspector-pager" aria-label={`${label} navigation`}>
            <button type="button" className="button-secondary text-sm" disabled={!onPrev} onClick={() => onPrev?.()} aria-keyshortcuts="k">Previous</button>
            {position && <span className="tabular text-xs text-muted" aria-live="polite">{position}</span>}
            <button type="button" className="button-secondary text-sm" disabled={!onNext} onClick={() => onNext?.()} aria-keyshortcuts="j">Next</button>
          </nav>
        )}
        <div className="ws-inspector-body">{children}</div>
        {footer && <footer className="ws-inspector-footer">{footer}</footer>}
      </aside>
    </>,
    document.body,
  );
}
