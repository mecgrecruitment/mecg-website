// Rolling delivery calendar. Every company gets one email, on the business day
// its enrollment is planned, which is always after the day it was approved.
// The automatic list reads its holidays from settings. Hand-sent emails use
// knownHolidays, which is also the settings default. Add next year's here.
export const knownHolidays: readonly string[] = ["2027-01-18"]; // Martin Luther King Jr. Day
export const dailyLimit = 50;
export const planningZone = "America/New_York";
export const windowOpens = 8;
export const windowCloses = 11;
// Enrollment stops 30 minutes before the window closes so Apollo has time to
// send step 1 the same morning. A later job waits for the next plan.
export const enrollCutoffMinute = 10 * 60 + 30;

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
export function isBusinessDay(day: string, holidays: readonly string[] = knownHolidays) {
  return isWeekday(day) && !holidays.includes(day);
}
export function addDays(day: string, count: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
// The first business day on or after `day`.
export function nextBusinessDay(day: string, holidays: readonly string[] = knownHolidays) {
  let current = day;
  while (!isBusinessDay(current, holidays)) current = addDays(current, 1);
  return current;
}
export function businessDay(day: string, advance: number, holidays: readonly string[] = knownHolidays) {
  let current = day;
  for (let i = 0; i < advance; ) {
    current = addDays(current, 1);
    if (isBusinessDay(current, holidays)) i++;
  }
  return current;
}
// Business days, 8 to 11 am in the recipient's time zone.
export function allowedTime(instant: Date, zone: string, holidays: readonly string[] = knownHolidays) {
  const t = localClock(instant, zone);
  return isBusinessDay(t.day, holidays) && t.hour >= windowOpens && t.hour < windowCloses;
}
// Whether a job planned for `day` may enroll now. "wait" keeps it queued for
// later this morning; "closed" means the plan for that day has passed.
export function enrollWindow(
  instant: Date,
  zone: string,
  day: string,
  holidays: readonly string[] = knownHolidays,
): "wait" | "open" | "closed" {
  const t = localClock(instant, zone);
  if (t.day < day || (t.day === day && t.hour < windowOpens)) return "wait";
  return t.day === day && allowedTime(instant, zone, holidays) && t.hour * 60 + t.minute < enrollCutoffMinute
    ? "open"
    : "closed";
}
// The day the planner fills: today in Eastern time when it is a business day.
export function planningDay(instant: Date, holidays: readonly string[] = knownHolidays) {
  return nextBusinessDay(localClock(instant, planningZone).day, holidays);
}
export function due(now: Date, lastFull: string | null, lastEvents: string | null) {
  const eastern = localClock(now, planningZone);
  const elapsed = (value: string | null) => (value ? (now.getTime() - Date.parse(value)) / 60000 : Infinity);
  const isDay = eastern.hour >= 7 && eastern.hour < 23;
  const full = elapsed(lastFull) >= (isDay ? 15 : 60);
  return full ? "full" : elapsed(lastEvents) >= 5 ? "events" : "idle";
}

// One planned or sent email, keyed by approval, so an email that already went
// out is not counted twice.
// `queued` is planned but not yet handed to Apollo.
export type Commitment = { id: string; day: string; queued?: boolean };
function booked(day: string, committed: Commitment[]) {
  return new Set(committed.filter((c) => c.day === day).map((c) => c.id)).size;
}
export function dayCapacity(day: string, committed: Commitment[], other = 0, limit: number = dailyLimit) {
  const ceiling = Math.min(dailyLimit, limit);
  const count = booked(day, committed);
  const queued = booked(day, committed.filter((c) => c.queued));
  return { day, booked: count, queued, other, remaining: ceiling - count - other, limit: ceiling };
}
// Capacity for new emails on `day` after scheduled traffic and earlier plans.
export function deliveryPlan(day: string, committed: Commitment[], other = 0, limit: number = dailyLimit) {
  const capacity = dayCapacity(day, committed, other, limit);
  return { ...capacity, available: Math.max(0, capacity.remaining) };
}
export type DeliveryPlan = ReturnType<typeof deliveryPlan>;
// Why waiting companies aren't all going out, in words for the page and the
// plan report. Empty when everyone fits.
export function roomMessage(plan: DeliveryPlan, waiting: number, today: string) {
  const room = plan.limit - plan.other;
  const when = plan.day === today ? "today" : "on " + plan.day;
  if (waiting <= 0 || !plan.other || plan.booked + waiting <= room) return "";
  if (room <= 0)
    return `No automatic emails ${when}. Hand-sent emails are using all ${plan.limit}. Waiting companies move to the next business day.`;
  return `Room for ${room} automatic ${room === 1 ? "email" : "emails"} ${when}. ${plan.other} are kept for hand-sent ones. Waiting companies move to the next business day.`;
}
// Approved emails go out on a later business day, never the day of approval,
// so a board member has the rest of that day to withdraw one.
export function approvedBefore(approvedAt: string, day: string) {
  return localClock(new Date(approvedAt), planningZone).day < day;
}
// Pick the day's companies: highest score first, never more than capacity.
export type Candidate = { id: string; approval: string; score: number; rank: number | null; name: string };
export function chooseForDay(candidates: Candidate[], capacity: number) {
  return [...candidates]
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, Math.max(0, capacity));
}
