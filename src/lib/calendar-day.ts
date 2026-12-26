const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** A YYYY-MM-DD calendar day, formatted without a time zone shift. */
export function formatCalendarDay(value: string): string {
  return dayFormat.format(new Date(`${value}T00:00:00Z`));
}
