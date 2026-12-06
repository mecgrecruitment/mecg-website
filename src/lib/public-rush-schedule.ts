import type { PublicRecruitment, PublicRecruitmentEvent } from "@/lib/public-recruitment";
import { isRushEventOver } from "@/lib/rush-dates";

const WINTER_2027_NAME = "Winter 2027 Rush";

// Public recruitment events from MECG's January 2027 calendar. All times are Eastern.
const WINTER_2027_EVENTS: readonly PublicRecruitmentEvent[] = [
  { id: "winter-2027-union-winterfest", name: "Union Winterfest", kind: "SOCIAL", startsAt: "2027-01-13T16:00:00-05:00", endsAt: "2027-01-13T19:00:00-05:00", location: "Michigan Union", visibility: "PUBLIC" },
  { id: "winter-2027-north-winterfest", name: "North Winterfest", kind: "SOCIAL", startsAt: "2027-01-15T13:00:00-05:00", endsAt: "2027-01-15T16:00:00-05:00", location: "Pierpont Commons", visibility: "PUBLIC" },
  { id: "winter-2027-mass-meeting", name: "Mass Meeting", kind: "MASS_MEETING", startsAt: "2027-01-20T19:30:00-05:00", endsAt: "2027-01-20T21:00:00-05:00", location: null, visibility: "PUBLIC" },
  { id: "winter-2027-professional-panel", name: "Professional Panel", kind: "SOCIAL", startsAt: "2027-01-26T19:30:00-05:00", endsAt: "2027-01-26T21:00:00-05:00", location: null, visibility: "PUBLIC" },
  { id: "winter-2027-meet-the-members", name: "Meet the Members", kind: "MIXER", startsAt: "2027-01-28T18:00:00-05:00", endsAt: "2027-01-28T19:30:00-05:00", location: null, visibility: "PUBLIC" },
];

export function publicRushSchedule(recruitment: PublicRecruitment, now = Date.now()) {
  const upcoming = (events: readonly PublicRecruitmentEvent[]) =>
    events.filter(event => !isRushEventOver(event.startsAt, event.endsAt, now));
  const events = upcoming(recruitment.events);
  const cycleName = recruitment.cycle?.name;

  // The live Winter 2027 cycle takes over its public schedule, including cancellations.
  if (events.length || /\bwinter\s+2027\b/i.test(cycleName ?? "")) {
    return { kind: "published", name: cycleName, events } as const;
  }

  const announced = upcoming(WINTER_2027_EVENTS);
  if (announced.length) {
    return { kind: "announced", name: WINTER_2027_NAME, events: announced } as const;
  }

  return { kind: recruitment.kind === "unavailable" ? "unavailable" : "published", name: cycleName, events } as const;
}
