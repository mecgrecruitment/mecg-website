"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Link from "next/link";
import { useSyncExternalStore } from "react";

const DISMISS_KEY = "mecg-rush-banner-dismissed";
const listeners = new Set<() => void>();

function subscribeClock(onChange: () => void) {
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}
function subscribeDismiss(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}
const readDismissed = (closesAt: string) => {
  try { return window.sessionStorage.getItem(DISMISS_KEY) === closesAt; } catch { return false; }
};

export function timeLeft(ms: number) {
  if (ms <= 0) return null;
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days >= 2) return `${days} days left`;
  if (days === 1) return `1 day ${hours}h left`;
  if (hours >= 1) return `${hours}h ${minutes % 60}m left`;
  return `${Math.max(1, minutes)} min left`;
}

// Shown on every public page while applications are open. It counts down to the deadline,
// hides itself when the window closes and stays dismissed for the browser session.
export default function RushBanner({ closesAt, cycleName }: { closesAt: string | null; cycleName?: string }) {
  const now = useSyncExternalStore<number | null>(subscribeClock, () => Math.floor(Date.now() / 30_000) * 30_000, () => null);
  const dismissed = useSyncExternalStore(subscribeDismiss, () => readDismissed(closesAt ?? "open"), () => false);
  const left = closesAt && now !== null ? timeLeft(Date.parse(closesAt) - now) : undefined;
  if (dismissed || left === null) return null;

  const dismiss = () => {
    try { window.sessionStorage.setItem(DISMISS_KEY, closesAt ?? "open"); } catch {}
    listeners.forEach((listener) => listener());
  };

  return (
    <aside data-rush className="rush-banner" aria-label="Applications are open">
      <span className="rush-banner-dot" aria-hidden="true" />
      <p>
        <b>{cycleName ? `${cycleName} applications are open` : "Applications are open"}</b>
        {left ? <span>{left}</span> : null}
      </p>
      <Link href="/apply" className="rush-banner-cta">Apply</Link>
      <button type="button" className="rush-banner-close" onClick={dismiss} aria-label="Hide this notice">×</button>
    </aside>
  );
}
