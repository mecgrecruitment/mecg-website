// Compact date parts for the Join page's rush schedule. Every time is Ann Arbor time,
// and the section states the time zone once, so the rows can stay short.
import { DEFAULT_RUSH_EVENT_LENGTH_MS } from "@/lib/rush-week";

const ZONE = "America/Detroit";
const DATE_PARTS = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", weekday: "short", timeZone: ZONE });
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: ZONE });
const CLOCK_PARTS = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONE });

function clock(iso: string) {
  const parts = CLOCK_PARTS.formatToParts(new Date(iso));
  const hour = parts.find(part => part.type === "hour")?.value ?? "";
  const minute = parts.find(part => part.type === "minute")?.value ?? "00";
  const period = (parts.find(part => part.type === "dayPeriod")?.value ?? "").toUpperCase();
  return { time: minute === "00" ? hour : `${hour}:${minute}`, period };
}

/** "6–8 PM", "11:30 AM–1 PM" or "5 PM" when there is no end time. */
export function formatRushTimeRange(startsAt: string, endsAt?: string | null) {
  const start = clock(startsAt);
  if (!endsAt) return `${start.time} ${start.period}`;
  const end = clock(endsAt);
  return start.period === end.period ? `${start.time}–${end.time} ${end.period}` : `${start.time} ${start.period}–${end.time} ${end.period}`;
}

export function rushDateParts(startsAt: string, endsAt?: string | null) {
  const parts = DATE_PARTS.formatToParts(new Date(startsAt));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? "";
  return { month: get("month"), day: get("day"), weekday: get("weekday"), time: formatRushTimeRange(startsAt, endsAt) };
}

/** An event counts as over once its end (or, with no end, its start plus two hours) has passed. */
export function isRushEventOver(startsAt: string, endsAt: string | null | undefined, now = Date.now()) {
  const end = endsAt ? Date.parse(endsAt) : Date.parse(startsAt) + DEFAULT_RUSH_EVENT_LENGTH_MS;
  return end <= now;
}

/** Calendar days between two events in Ann Arbor, as the timeline says it: "Same day", "Next day", "5 days later". */
export function rushGapLabel(previousStartsAt: string, startsAt: string) {
  const day = (iso: string) => Date.parse(`${DAY_KEY.format(new Date(iso))}T00:00:00Z`);
  const days = Math.round((day(startsAt) - day(previousStartsAt)) / 86_400_000);
  if (days <= 0) return "Same day";
  if (days === 1) return "Next day";
  return `${days} days later`;
}

/** Group by local day before doing calendar arithmetic, including late evening events. */
export function rushMonths(events: readonly { id: string; name: string; startsAt: string }[]) {
  type Day = { id: string; names: string[]; label: string };
  const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: ZONE });
  const months = new Map<string, Map<number, Day>>();
  for (const event of events) {
    const date = DAY_KEY.format(new Date(event.startsAt));
    const month = date.slice(0, 7);
    const day = Number(date.slice(-2));
    const days = months.get(month) ?? new Map<number, Day>();
    const entry: Day = days.get(day) ?? { id: event.id, names: [], label: fullDate.format(new Date(event.startsAt)) };
    entry.names.push(event.name);
    days.set(day, entry);
    months.set(month, days);
  }
  return Array.from(months, ([month, days]) => {
    const first = new Date(`${month}-01T00:00:00Z`);
    return {
      label: first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
      offset: first.getUTCDay(),
      length: new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(),
      days,
    };
  });
}
