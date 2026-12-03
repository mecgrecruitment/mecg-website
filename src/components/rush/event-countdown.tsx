"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}

// "Starts in 2 days, 4 hours." The server can't know the visitor's clock, so it renders nothing and the
// browser fills it in on hydration, then refreshes every 30 seconds.
export default function EventCountdown({ startsAt }: { startsAt: string }) {
  const now = useSyncExternalStore<number | null>(subscribe, () => Math.floor(Date.now() / 30_000) * 30_000, () => null);
  if (now === null) return null;
  const minutes = Math.round((Date.parse(startsAt) - now) / 60_000);
  if (minutes <= 0) return <span>Starting now</span>;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts = days ? [`${days} day${days === 1 ? "" : "s"}`, hours ? `${hours} hour${hours === 1 ? "" : "s"}` : ""] : hours ? [`${hours} hour${hours === 1 ? "" : "s"}`, mins ? `${mins} min` : ""] : [`${mins} min`];
  return <span>Starts in {parts.filter(Boolean).join(", ")}</span>;
}
