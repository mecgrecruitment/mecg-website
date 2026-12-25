// Refresh loops for the admin pages that watch live work. Each one ends itself
// once the thing it watches can no longer change on its own.

export const RESULTS_REFRESH_MS = 30_000;
export const ATTENDANCE_REFRESH_MS = 8_000;
// submit_event_observation accepts notes until four hours after check-in closes.
const OBSERVATION_GRACE_MS = 4 * 60 * 60 * 1000;

const FINISHED_ROUND_STATUSES = ["FROZEN", "FINALIZED", "ARCHIVED"];

export function isRoundFinished(status: string) {
  return FINISHED_ROUND_STATUSES.includes(status);
}

export function isAttendanceFinished(status: string, checkinClosesAt: string, now: number) {
  return status === "CLOSED" || status === "CANCELLED" || now > Date.parse(checkinClosesAt) + OBSERVATION_GRACE_MS;
}

// Refreshes only while the tab is showing. Returns the cleanup for an effect.
export function startResultsRefresh({ roundStatus, refresh, onTick }: { roundStatus: string; refresh: () => void; onTick: (secondsAgo: number) => void }) {
  if (isRoundFinished(roundStatus)) return () => {};
  let last = Date.now();
  function tick() {
    const current = Date.now();
    if (document.visibilityState === "visible" && current - last >= RESULTS_REFRESH_MS) {
      last = current;
      refresh();
    }
    onTick(Math.round((current - last) / 1000));
  }
  const timer = window.setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}

export function startAttendanceRefresh({ status, checkinClosesAt, refresh, onStop }: { status: string; checkinClosesAt: string; refresh: () => void; onStop: () => void }) {
  if (isAttendanceFinished(status, checkinClosesAt, Date.now())) {
    onStop();
    return () => {};
  }
  const timer = window.setInterval(() => {
    // A hidden tab waits, so it still gets its last refresh when it comes back.
    if (document.visibilityState !== "visible") return;
    if (isAttendanceFinished(status, checkinClosesAt, Date.now())) {
      window.clearInterval(timer);
      onStop();
    }
    refresh();
  }, ATTENDANCE_REFRESH_MS);
  return () => window.clearInterval(timer);
}
