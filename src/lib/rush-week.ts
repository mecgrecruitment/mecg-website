// An event with no end time counts as running for two hours, the length of a typical rush event.
export const DEFAULT_RUSH_EVENT_LENGTH_MS = 2 * 60 * 60 * 1000;
const DETROIT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit", year: "numeric", month: "2-digit", day: "2-digit" });

/** True when the moment falls on today's date in Ann Arbor. */
export function isTodayInAnnArbor(value: string, now = new Date()) {
  return DETROIT_DAY.format(new Date(value)) === DETROIT_DAY.format(now);
}
