type EventDate = {
  status: string;
  starts_at: string;
  ends_at?: string | null;
};

// The dashboard and interview schedule must agree even during a live event.
// Input is ordered by starts_at, then id. Drafts never count as a booking.
export function recruitmentAgenda<T extends EventDate>(events: readonly T[], at: Date) {
  const now = at.getTime();
  const live: T[] = [];
  const upcoming: T[] = [];
  const past: T[] = [];
  const drafts: T[] = [];
  const inactive: T[] = [];

  for (const event of events) {
    const start = Date.parse(event.starts_at);
    const end = Date.parse(event.ends_at ?? event.starts_at);
    if (event.status === "CANCELLED" || event.status === "CLOSED") inactive.push(event);
    else if (event.status !== "PUBLISHED") drafts.push(event);
    else if (end < now) past.push(event);
    else if (start <= now) live.push(event);
    else upcoming.push(event);
  }
  return { live, upcoming, past: past.reverse(), drafts, inactive };
}
