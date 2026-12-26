"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";

const UNCONFIRMED = "Save could not be confirmed. Reload to check before retrying.";

async function post(url: string, payload: unknown): Promise<string | null> {
  try {
    const { response, body } = await fetchJsonWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 15_000, authorizedFetch);
    if (response.ok && body && typeof body === "object" && "ok" in body && body.ok === true) return null;
    return body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : UNCONFIRMED;
  } catch {
    return `${UNCONFIRMED} Your entry is still here.`;
  }
}

export function useSubmit(onSuccess: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  async function run(url: string, payload: unknown) {
    if (locked.current) return;
    locked.current = true; setPending(true); setError("");
    try {
      const failure = await post(url, payload);
      if (failure) { setError(failure); return; }
      onSuccess();
      router.refresh();
    } finally { locked.current = false; setPending(false); }
  }
  return { pending, error, setError, run, busy: () => locked.current };
}

// A save can move a record to another group or remount its form, so the
// success message and the focus live in one region the parent owns.
export type Announce = (message: string) => void;

export function useSavedNotice() {
  const [text, setText] = useState("");
  const ref = useRef<HTMLParagraphElement>(null);
  const announce: Announce = (message) => { setText(message); requestAnimationFrame(() => ref.current?.focus()); };
  return { text, ref, announce };
}

/** `reserveSpace` keeps the empty region's line height instead of hiding it. */
export function SavedNotice({ text, focusRef, reserveSpace }: { text: string; focusRef: RefObject<HTMLParagraphElement | null>; reserveSpace?: boolean }) {
  const look = reserveSpace ? "min-h-6 text-sm leading-6 text-success" : text ? "text-sm leading-6 text-success" : "sr-only";
  return <p ref={focusRef} tabIndex={-1} role="status" aria-live="polite" className={look}>{text}</p>;
}
