// Compact date parts for the Join page's rush schedule. Every time is Ann Arbor time,
// and the section states the time zone once, so the rows can stay short.
import { DEFAULT_RUSH_EVENT_LENGTH_MS } from "@/lib/rush-week";

const ZONE = "America/Detroit";
const DATE_PARTS = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", weekday: "short", timeZone: ZONE });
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
