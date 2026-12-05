import type { PublicRecruitmentEvent } from "@/lib/public-recruitment";

// Rush-week mode for the home page: the next public event, and whether it is today in Ann Arbor.
// An event with no end time counts as running for two hours, the length of a typical rush event.
export const DEFAULT_RUSH_EVENT_LENGTH_MS = 2 * 60 * 60 * 1000;
const DETROIT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit", year: "numeric", month: "2-digit", day: "2-digit" });

export type NextRushEvent = { event: PublicRecruitmentEvent; happeningNow: boolean; today: boolean; laterToday: number };

export function nextRushEvent(events: readonly PublicRecruitmentEvent[], now = new Date()): NextRushEvent | null {
  const nowMs = now.getTime();
  const end = (event: PublicRecruitmentEvent) => event.endsAt ? Date.parse(event.endsAt) : Date.parse(event.startsAt) + DEFAULT_RUSH_EVENT_LENGTH_MS;
  const upcoming = events.filter(event => end(event) > nowMs).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const event = upcoming[0];
  if (!event) return null;
  const todayKey = DETROIT_DAY.format(now);
  const sameDay = (value: string) => DETROIT_DAY.format(new Date(value)) === todayKey;
  return {
    event,
    happeningNow: Date.parse(event.startsAt) <= nowMs,
    today: sameDay(event.startsAt),
    // Other events still ahead today, so the card can say "plus 1 more today".
    laterToday: upcoming.slice(1).filter(other => sameDay(other.startsAt)).length,
  };
}

/** A maps search for the event's place; rush events list a building and room, never coordinates. */
export function mapsUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location}, Ann Arbor, MI`)}`;
}

/** True when the moment falls on today's date in Ann Arbor. */
export function isTodayInAnnArbor(value: string, now = new Date()) {
  return DETROIT_DAY.format(new Date(value)) === DETROIT_DAY.format(now);
}
