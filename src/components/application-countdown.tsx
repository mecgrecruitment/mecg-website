"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type CountdownParts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
};

function subscribe(onStoreChange: () => void) {
  const id = window.setInterval(onStoreChange, 1000);
  return () => window.clearInterval(id);
}

function getNow() {
  return Date.now();
}

function formatRemaining(ms: number): CountdownParts {
  if (ms <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  }

  const totalSeconds = Math.floor(ms / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    done: false,
  };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

const UNITS = [
  { key: "days", label: "Days" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
] as const;

// /join is cached for 60 seconds, so the refresh at opening can return the page
// built before it. Try again a few times, spread out so open tabs do not all
// ask the server at once.
const RETRY_DELAYS_MS = [15_000, 70_000, 85_000];
const RETRY_JITTER_MS = 5_000;

export default function ApplicationCountdown({ opensAt, applyHref }: { opensAt: string; applyHref?: string }) {
  // The server has no clock the browser will agree with, and a server snapshot
  // of Date.parse(opensAt) made the static HTML read "Applications are open
  // now." before the window opened. Render the pre-open shell with placeholders
  // instead; useSyncExternalStore swaps in real digits on hydration without a
  // mismatch. Both callers only mount this while isBeforeApplicationOpen.
  const now = useSyncExternalStore<number | null>(subscribe, getNow, () => null);
  const remaining = now === null ? null : formatRemaining(Date.parse(opensAt) - now);

  // /apply is a server component, so the applicant sits on the stale "reload
  // once the countdown reaches zero" panel until they refresh by hand. Pull the
  // fresh server render for them the moment the window opens. The ref latch
  // matters: the store ticks every second and refresh() re-renders us, so an
  // unguarded effect would loop the server once a second at 20:00 under load.
  const router = useRouter();
  const refreshed = useRef(false);
  useEffect(() => {
    if (!remaining?.done || refreshed.current) return;
    refreshed.current = true;
    router.refresh();
  }, [remaining?.done, router]);

  // A fresh render unmounts this component, which cancels whatever is left.
  useEffect(() => {
    if (!remaining?.done) return;
    const timers = RETRY_DELAYS_MS.map((delay) =>
      window.setTimeout(() => router.refresh(), delay + Math.random() * RETRY_JITTER_MS));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [remaining?.done, router]);

  if (remaining?.done) {
    return (
      <>
        <p className="mt-4 text-sm font-semibold text-success" role="status">
          Applications are open now.
        </p>
        {applyHref ? (
          <Link href={applyHref} prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-mecg-blue underline underline-offset-4">
            Go to the application
          </Link>
        ) : null}
      </>
    );
  }

  return (
    <div className="mt-6" aria-live="polite">
      <p className="text-sm font-semibold text-mecg-orange-ink">
        Applications open in
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {UNITS.map(({ key, label }) => (
          <div
            key={key}
            className="rounded-xl bg-wash px-3 py-4 text-center inset-ring inset-ring-line"
          >
            <p className="tabular text-3xl font-semibold tracking-tight text-mecg-navy">
              {remaining ? pad(remaining[key]) : "--"}
            </p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-label text-muted">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
