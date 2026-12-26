import { normalizeLinkSource } from "@/lib/link-source";

export type LinkSummaryRow = { source: string; week: number; total: number; signups: number };

// Joins daily visit counts with interest sign-ups whose how_heard carries "link:<tag>".
// Sorted by sign-ups, then visits, so the links worth repeating come first.
export function summarizeLinks(
  visits: ReadonlyArray<{ source: string; day: string; visits: number }>,
  signups: ReadonlyArray<{ how_heard: string | null }>,
  now: Date,
): LinkSummaryRow[] {
  // day is the Detroit date, so the window starts six Detroit days back.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit" }).format(now);
  const weekStart = new Date(Date.parse(today) - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = new Map<string, LinkSummaryRow>();
  const row = (source: string) => {
    let entry = rows.get(source);
    if (!entry) { entry = { source, week: 0, total: 0, signups: 0 }; rows.set(source, entry); }
    return entry;
  };
  for (const visit of visits) {
    const entry = row(visit.source);
    entry.total += visit.visits;
    if (visit.day >= weekStart) entry.week += visit.visits;
  }
  for (const signup of signups) {
    const source = normalizeLinkSource(signup.how_heard?.match(/link:([a-z0-9-]+)/)?.[1]);
    if (source) row(source).signups += 1;
  }
  return [...rows.values()].sort((a, b) => b.signups - a.signups || b.total - a.total || a.source.localeCompare(b.source));
}
