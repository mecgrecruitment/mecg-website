"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startAttendanceRefresh } from "@/lib/admin-refresh";

export default function AttendanceRefresh({ status, checkinClosesAt }: { status: string; checkinClosesAt: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Remembers which schedule stopped, so an extended event starts again.
  const schedule = `${status} ${checkinClosesAt}`;
  const [stoppedSchedule, setStoppedSchedule] = useState<string | null>(null);

  const refresh = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  useEffect(
    () => startAttendanceRefresh({ status, checkinClosesAt, refresh, onStop: () => setStoppedSchedule(`${status} ${checkinClosesAt}`) }),
    [status, checkinClosesAt, refresh],
  );

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
      <button type="button" onClick={refresh} disabled={pending} className="font-semibold underline underline-offset-2 disabled:opacity-50">
        {pending ? "Refreshing…" : "Refresh now"}
      </button>
      <span aria-live="polite">
        {pending ? "Updating attendance…" : stoppedSchedule === schedule ? "Automatic updates are off" : "Updates every 8 seconds"}
      </span>
    </div>
  );
}
