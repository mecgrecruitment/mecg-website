export const waveDay = "2026-12-23";
export const restartDay = "2027-01-05";
export const dailyLimit = 50;
export function localClock(instant: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
  }).formatToParts(instant);
  const pick = (k: string) => parts.find((p) => p.type === k)!.value;
  return {
    day: pick("year") + "-" + pick("month") + "-" + pick("day"),
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
    weekday: !["Sat", "Sun"].includes(pick("weekday")),
  };
}
export function inBreak(day: string) {
  return day > waveDay && day < restartDay;
}
export function allowedTime(instant: Date, zone: string) {
  const t = localClock(instant, zone);
  return (
    t.weekday && t.hour >= 8 && t.hour < 11 && !inBreak(t.day) && (t.day === waveDay || t.day >= restartDay)
  );
}
// When a queued first email may leave. "wait" keeps it queued for the morning.
export function sendWindow(instant: Date, zone: string, wave: string): "wait" | "open" | "closed" {
  const t = localClock(instant, zone);
  if (t.day < wave || (t.day === wave && t.hour < 8)) return "wait";
  return t.day === wave && allowedTime(instant, zone) ? "open" : "closed";
}
export function businessDay(day: string, advance: number) {
  const date = new Date(day + "T12:00:00Z");
  for (let i = 0; i < advance;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (![0, 6].includes(date.getUTCDay())) i++;
  }
  return date.toISOString().slice(0, 10);
}
// The two dates are required outcomes of the W27 test, never an inference
// about how a particular Apollo account counts paused days or holidays.
export function plannedDates(start: string) {
  const second = start === waveDay ? restartDay : businessDay(start, 5);
  return [start, second, businessDay(second, 7)];
}
export function due(now: Date, lastFull: string | null, lastEvents: string | null) {
  const eastern = localClock(now, "America/New_York");
  const elapsed = (value: string | null) => (value ? (now.getTime() - Date.parse(value)) / 60000 : Infinity);
  const isDay = eastern.hour >= 7 && eastern.hour < 23;
  const full = elapsed(lastFull) >= (isDay ? 15 : 60);
  return full ? "full" : elapsed(lastEvents) >= 5 ? "events" : "idle";
}

// Count the whole sequence, including follow-ups from earlier cohorts. The
// provider remains the final cap on actual messages in any one mailbox day.
export type Commitment = { id: string; day: string };
export function deliveryPlan(start: string, committed: Commitment[], other = 0, limit: number = dailyLimit) {
  const ceiling = Math.min(dailyLimit, limit);
  const days = plannedDates(start).map((day) => {
    const booked = new Set(committed.filter((c) => c.day === day).map((c) => c.id)).size;
    return { day, booked, other, remaining: ceiling - booked - other };
  });
  return { limit: ceiling, days, available: Math.min(...days.map((d) => d.remaining)) };
}
export type DeliveryPlan = ReturnType<typeof deliveryPlan>;
