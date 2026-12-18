"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Modal confirmation on the native <dialog>: the browser traps focus, makes the
 * page inert and handles Esc. This component adds focus return to whatever
 * opened it and keeps `open` as the single source of truth, so a parent can
 * keep the dialog up while a request is pending.
 *
 * Destructive dialogs focus Cancel first, so a stray Enter cannot confirm.
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  pending = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  pending?: boolean;
  /** Shown beside the action that failed, and announced. */
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      (tone === "danger" ? cancelRef.current : confirmRef.current)?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      const target = opener.current;
      opener.current = null;
      if (target?.isConnected) target.focus();
    }
  }, [open, tone]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
      className="ws-dialog"
      onCancel={(event) => {
        // Esc: let React state decide, so a pending request cannot be abandoned by accident.
        event.preventDefault();
        if (!pending) onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <div className="ws-dialog-body">
        <h2 id={titleId} className="text-balance text-base font-semibold text-mecg-navy">{title}</h2>
        {children && <div id={bodyId} className="mt-2 text-pretty text-sm text-muted">{children}</div>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-danger-wash px-3 py-2 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" className="button-secondary text-sm" disabled={pending} onClick={onCancel}>{cancelLabel}</button>
          <button
            ref={confirmRef}
            type="button"
            disabled={pending}
            onClick={onConfirm}
            className={tone === "danger" ? "ws-danger-button text-sm" : "button-primary text-sm"}
          >
            {pending ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
