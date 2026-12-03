import { safeHumanLocation } from "@/app/applicant/safe-location";

export type CalendarEvent = { id: string; name: string; startsAt: string; endsAt?: string | null; location?: string | null; description?: string | null; url?: string | null };

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

// RFC 5545 3.3.11: backslash, comma, semicolon and newline are structural in TEXT values.
export const escapeIcsText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");

// RFC 5545 3.1: lines longer than 75 octets fold onto continuation lines that start with a space.
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const width = new TextEncoder().encode(char).length;
    if (size + width > (parts.length ? 74 : 75)) { parts.push(current); current = ""; size = 0; }
    current += char;
    size += width;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function buildCalendar(events: CalendarEvent[], options: { name?: string; now?: Date } = {}) {
  const now = stamp(options.now ?? new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MECG//Rush calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  if (options.name) lines.push(`X-WR-CALNAME:${escapeIcsText(options.name)}`, "X-WR-TIMEZONE:America/Detroit", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H");
  for (const event of events) {
    const start = new Date(event.startsAt);
    if (!Number.isFinite(start.getTime())) continue;
    const endTime = event.endsAt ? new Date(event.endsAt) : null;
    const end = endTime && endTime > start ? endTime : new Date(start.getTime() + 60 * 60 * 1000);
    const location = safeHumanLocation(event.location);
    lines.push("BEGIN:VEVENT", `UID:${event.id}@mecg`, `DTSTAMP:${now}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${escapeIcsText(event.name)}`);
    if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// One feed for the whole public rush calendar. webcal:// opens the device's calendar app with a
// subscription, so later changes to the schedule arrive on their own.
export const RUSH_CALENDAR_PATH = "/api/events/calendar.ics";
export const rushCalendarLinks = (siteUrl: string) => {
  const webcal = `${siteUrl.replace(/^https?:/, "webcal:")}${RUSH_CALENDAR_PATH}`;
  return { webcal, google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}` };
};
