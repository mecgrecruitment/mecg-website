import { normalizeLinkSource } from "@/lib/link-source";

export type FunnelStage = { key: string; label: string; count: number };
export type SourceFunnel = { source: string; signups: number; checkedIn: number; applied: number };

type Signup = { email: string | null; how_heard: string | null };
type Person = { pnm_id: string; pnms: { normalized_contact: string | null } | null };
type Application = Person & { status: string };

const normal = (value: string | null | undefined) => value?.trim().toLowerCase() || null;
export const NO_LINK = "No link";

// The rush funnel for one cycle: tagged-link visits, interest sign-ups, people who checked in at
// an event, people who started an application and people who submitted one. Sign-ups are matched
// to check-ins and applications by email, so each link shows how far its people got.
export function summarizeFunnel(input: {
  linkVisits: number;
  signups: ReadonlyArray<Signup>;
  checkins: ReadonlyArray<Person>;
  applications: ReadonlyArray<Application>;
}): { stages: FunnelStage[]; sources: SourceFunnel[] } {
  const checkedIn = new Set(input.checkins.map((row) => row.pnm_id));
  const checkedInEmails = new Set(input.checkins.map((row) => normal(row.pnms?.normalized_contact)).filter(Boolean));
  const started = input.applications;
  const submitted = input.applications.filter((row) => row.status !== "DRAFT");
  const appliedEmails = new Set(submitted.map((row) => normal(row.pnms?.normalized_contact)).filter(Boolean));

  const bySource = new Map<string, SourceFunnel>();
  const seen = new Set<string>();
  for (const signup of input.signups) {
    const email = normal(signup.email);
    if (email && seen.has(email)) continue;
    if (email) seen.add(email);
    const source = normalizeLinkSource(signup.how_heard?.match(/link:([a-z0-9-]+)/)?.[1]) ?? NO_LINK;
    let entry = bySource.get(source);
    if (!entry) { entry = { source, signups: 0, checkedIn: 0, applied: 0 }; bySource.set(source, entry); }
    entry.signups += 1;
    if (email && checkedInEmails.has(email)) entry.checkedIn += 1;
    if (email && appliedEmails.has(email)) entry.applied += 1;
  }

  return {
    stages: [
      { key: "visits", label: "Visits from rush links", count: input.linkVisits },
      { key: "signups", label: "Joined the interest list", count: seen.size + input.signups.filter((row) => !normal(row.email)).length },
      { key: "checkins", label: "Checked in at an event", count: checkedIn.size },
      { key: "started", label: "Started an application", count: new Set(started.map((row) => row.pnm_id)).size },
      { key: "submitted", label: "Submitted an application", count: new Set(submitted.map((row) => row.pnm_id)).size },
    ],
    sources: [...bySource.values()].sort((a, b) => (a.source === NO_LINK ? 1 : 0) - (b.source === NO_LINK ? 1 : 0) || b.applied - a.applied || b.signups - a.signups || a.source.localeCompare(b.source)),
  };
}
