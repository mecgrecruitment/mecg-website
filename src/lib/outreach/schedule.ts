export const earliestWaveDay = "2026-12-21";
export const waveDay = "2026-12-23";
export const returnDay = "2027-01-04";
export const restartDay = "2027-01-05";
export const lastStartDay = "2027-01-22";
// Weekdays with no first emails or follow-ups: Martin Luther King Jr. Day.
const holidays = ["2027-01-18"];
export function isWinterStart(day: string): boolean {
  return day >= returnDay && day <= lastStartDay && isBusinessDay(day);
}
export function isBusinessDay(day: string) {
  return isWeekday(day) && !holidays.includes(day);
}
export const dailyLimit = 50;
export type ReturnOffset = "same_day" | "next_business_day";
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
export function isWeekday(day: string) {
  const dow = new Date(day + "T12:00:00Z").getUTCDay();
  return dow !== 0 && dow !== 6;
}
// The first day on or after `day` that is a weekday and not a holiday.
export function nextWeekday(day: string) {
  const date = new Date(day + "T12:00:00Z");
  while (!isBusinessDay(date.toISOString().slice(0, 10))) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
export function inBreak(day: string, resumeDay: string = restartDay) {
  return day > waveDay && day < resumeDay;
}
export function isPreChristmasWave(day: string) {
  return day >= earliestWaveDay && day <= waveDay && isWeekday(day);
}
export function allowedTime(instant: Date, zone: string, resumeDay: string = restartDay) {
  const t = localClock(instant, zone);
  return (
    isBusinessDay(t.day) &&
    t.hour >= 8 &&
    t.hour < 11 &&
    !inBreak(t.day, resumeDay) &&
    ((t.day >= earliestWaveDay && t.day <= waveDay) || t.day >= resumeDay)
  );
}
// When a queued email may leave. "wait" keeps it queued for the morning.
export function sendWindow(
  instant: Date,
  zone: string,
  targetDay: string,
  resumeDay: string = targetDay >= returnDay && targetDay < restartDay ? targetDay : restartDay,
): "wait" | "open" | "closed" {
  const t = localClock(instant, zone);
  if (t.day < targetDay || (t.day === targetDay && t.hour < 8)) return "wait";
  return t.day === targetDay && allowedTime(instant, zone, resumeDay) ? "open" : "closed";
}
export function businessDay(day: string, advance: number) {
  const date = new Date(day + "T12:00:00Z");
  for (let i = 0; i < advance;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (isBusinessDay(date.toISOString().slice(0, 10))) i++;
  }
  return date.toISOString().slice(0, 10);
}
// Compute the follow-up date for a contact returning to work on `returnDate`.
// Defaults to the next business day so the email lands after their return-day inbox flood.
export function followUpDateForReturn(returnDate: string, offset: ReturnOffset = "next_business_day") {
  const firstBack = nextWeekday(returnDate);
  return offset === "same_day" ? firstBack : businessDay(firstBack, 1);
}
// Pre-Christmas waves (Dec 21-23) anchor Email 2 to the configured return-to-work
// follow-up day (Mon Jan 4 return day, Tue Jan 5 day-after default, or custom weekday).
// January waves ignore that setting: email 2 is five business days after email 1.
export function plannedDates(start: string, followUpDay?: string) {
  const resolvedFollowUp =
    followUpDay && followUpDay >= returnDay && isBusinessDay(followUpDay) ? followUpDay : restartDay;
  const second = isPreChristmasWave(start) ? resolvedFollowUp : businessDay(start, 5);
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
export function deliveryPlan(
  start: string,
  committed: Commitment[],
  other = 0,
  limit: number = dailyLimit,
  followUpDay?: string,
) {
  const ceiling = Math.min(dailyLimit, limit);
  const days = plannedDates(start, followUpDay).map((day) => {
    const booked = new Set(committed.filter((c) => c.day === day).map((c) => c.id)).size;
    return { day, booked, other, remaining: ceiling - booked - other };
  });
  return { limit: ceiling, days, available: Math.min(...days.map((d) => d.remaining)) };
}
export function dayCapacity(day: string, committed: Commitment[], other = 0, limit: number = dailyLimit) {
  const ceiling = Math.min(dailyLimit, limit);
  const booked = new Set(committed.filter((c) => c.day === day).map((c) => c.id)).size;
  return { day, booked, other, remaining: ceiling - booked - other, limit: ceiling };
}
export type DeliveryPlan = ReturnType<typeof deliveryPlan>;
