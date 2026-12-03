import { detroitDateTimeToIso } from "@/lib/detroit-date-time";

// Turns rows pasted from the rush calendar sheet into events the admin events API accepts.
// Each row is Date, Event, Time and optionally Location, split by tabs (a Google Sheets copy),
// pipes or two or more spaces. Times are Detroit time.

export type ImportedEvent = {
  line: number;
  name: string;
  kind: string;
  location: string;
  date: string;
  endsAt: string;
  checkinOpensAt: string;
  checkinClosesAt: string;
};
export type ImportProblem = { line: number; text: string; problem: string };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const CHECKIN_LEAD_MINUTES = 30;

export function guessEventKind(name: string) {
  const value = name.toLowerCase();
  if (/mass meeting|info(rmation)? (night|session)/.test(value)) return "MASS_MEETING";
  if (/office hours|coffee chat/.test(value)) return "OFFICE_HOURS";
  if (/speed ?dat/.test(value)) return "SPEED_DATING";
  if (/group case|case (night|workshop)/.test(value)) return "GROUP_CASE";
  if (/meet the members|mixer|meet mecg/.test(value)) return "MIXER";
  if (/social|winterfest|festifall|service|panel/.test(value)) return "SOCIAL";
  return "GENERAL";
}

function parseDate(text: string, year: number): { year: number; month: number; day: number } | null {
  const value = text.trim().toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s*/, "");
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) return { year: +match[1], month: +match[2], day: +match[3] };
  match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(value);
  if (match) return { year: match[3] ? (match[3].length === 2 ? 2000 + +match[3] : +match[3]) : year, month: +match[1], day: +match[2] };
  match = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(value);
  if (match) {
    const month = MONTHS.indexOf(match[1].slice(0, 3)) + 1;
    if (month > 0) return { year: match[3] ? +match[3] : year, month, day: +match[2] };
  }
  return null;
}

type Clock = { hour: number; minute: number; meridiem: "am" | "pm" | null };
function parseClock(text: string): Clock | null {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/.exec(text.trim().toLowerCase());
  if (!match) return null;
  const hour = +match[1];
  const minute = match[2] ? +match[2] : 0;
  if (hour < 1 || hour > 23 || minute > 59) return null;
  return { hour, minute, meridiem: match[3] ? (match[3][0] === "a" ? "am" : "pm") : null };
}
const to24 = (clock: Clock, meridiem: "am" | "pm") => {
  if (clock.hour > 12) return clock.hour;
  return meridiem === "am" ? clock.hour % 12 : (clock.hour % 12) + 12;
};

// "4–7 PM", "7:30-9 pm", "11 AM – 1 PM", "6 to 7:30pm". A single time gets an hour.
export function parseTimeRange(text: string): { start: [number, number]; end: [number, number] } | null {
  const parts = text.split(/\s*(?:–|—|-|to)\s*/i).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const start = parseClock(parts[0]);
  const end = parts[1] ? parseClock(parts[1]) : null;
  if (!start || (parts[1] && !end)) return null;
  const endMeridiem = end?.meridiem ?? start.meridiem ?? "pm";
  let startMeridiem = start.meridiem ?? endMeridiem;
  // "11–1 PM" means 11 AM to 1 PM: a start later than the end on the same meridiem flips to AM.
  if (!start.meridiem && end && start.hour <= 12 && end.hour <= 12 && start.hour % 12 > end.hour % 12) startMeridiem = "am";
  const startHour = to24(start, startMeridiem);
  const endClock = end ?? { hour: startHour + 1, minute: start.minute, meridiem: null };
  const endHour = end ? to24(end, endMeridiem) : Math.min(endClock.hour, 23);
  if (endHour * 60 + endClock.minute <= startHour * 60 + start.minute) return null;
  return { start: [startHour, start.minute], end: [endHour, endClock.minute] };
}

const local = (date: { year: number; month: number; day: number }, [hour, minute]: [number, number]) =>
  `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

const isHeader = (cells: string[]) => /^date$/i.test(cells[0]?.trim() ?? "") && /event|name/i.test(cells[1] ?? "");

export function parseEventRows(text: string, year: number): { events: ImportedEvent[]; problems: ImportProblem[] } {
  const events: ImportedEvent[] = [];
  const problems: ImportProblem[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim().replace(/^\|/, "").replace(/\|$/, "");
    if (!trimmed || /^[-|:\s]+$/.test(trimmed)) return;
    const cells = (raw.includes("\t") ? trimmed.split("\t") : trimmed.includes("|") ? trimmed.split("|") : trimmed.split(/\s{2,}/)).map((cell) => cell.trim());
    if (isHeader(cells)) return;
    const [dateText = "", name = "", timeText = "", location = ""] = cells;
    const date = parseDate(dateText, year);
    if (!date) return problems.push({ line, text: raw.trim(), problem: dateText ? `Could not read the date “${dateText}”.` : "Missing a date." });
    if (!name) return problems.push({ line, text: raw.trim(), problem: "Missing the event name." });
    const time = parseTimeRange(timeText);
    if (!time) return problems.push({ line, text: raw.trim(), problem: timeText ? `Could not read the time “${timeText}”. Try “7:30–9 PM”.` : "Missing a time." });
    let start: string, end: string;
    try {
      start = detroitDateTimeToIso(local(date, time.start));
      end = detroitDateTimeToIso(local(date, time.end));
    } catch {
      return problems.push({ line, text: raw.trim(), problem: "That date does not exist." });
    }
    const cleanLocation = location === "—" || location === "-" ? "" : location;
    events.push({
      line, name, kind: guessEventKind(name), location: cleanLocation,
      date: start, endsAt: end,
      checkinOpensAt: new Date(Date.parse(start) - CHECKIN_LEAD_MINUTES * 60_000).toISOString(),
      checkinClosesAt: end,
    });
  });
  return { events, problems };
}
