import { canonicalMajor } from "./major";
import { withDeadline } from "./supabase/timeout";
import { CLASS_YEAR_LABELS, type ClassYear } from "./workflow";

// rush.member_hash_live's answer, and the shape the phone ballot renders from it.
type BallotRow = { id: string; name: string; major: string | null; class_year: string | null };
export type HashLiveNote = { source: string; note: string };
export type HashLiveRpc = { presenting: BallotRow | null; applicationId: string | null; notes: HashLiveNote[]; openApplicationIds?: string[]; sealedApplicationIds?: string[]; stage?: string | null };
export type HashLivePresenting = { id: string; name: string; meta: string; decided: null };
export type HashLive = { presentingId: string | null; presenting: HashLivePresenting | null; applicationId: string | null; notes: HashLiveNote[]; openApplicationIds?: string[]; sealedApplicationIds?: string[]; stage?: string | null };

// A presenter is a cursor, never permission. Even a cached name, a stale
// pointer or an overlapping seal must not create a ballot on the phone.
export function openBallotIds(live: Pick<HashLive, "stage" | "openApplicationIds" | "sealedApplicationIds"> | null, stage: string | null) {
  const open = new Set(stage && live?.stage === stage ? live.openApplicationIds : []);
  for (const id of live?.sealedApplicationIds ?? []) open.delete(id);
  return open;
}

// A resumed stage can contain an old choice on a still-hidden applicant.
// Leave that choice, its note and even its applicant ID out of the page.
// Only signal whether to check for saved choices on subsequent openings.
export function initialBallotVotes<T extends { application_id: string }>(
  live: Pick<HashLive, "stage" | "openApplicationIds" | "sealedApplicationIds">, stage: string, votes: T[],
) {
  const open = openBallotIds(live, stage);
  const sealed = new Set(live.sealedApplicationIds);
  return {
    votes: votes.filter(({ application_id }) => open.has(application_id)),
    checkEarlierVotes: votes.some(({ application_id }) => !open.has(application_id) && !sealed.has(application_id)),
  };
}

export function hashBallotApplicant(row: BallotRow) {
  return {
    id: row.id,
    name: row.name,
    meta: [row.major ? canonicalMajor(row.major) : "", row.class_year ? CLASS_YEAR_LABELS[row.class_year as ClassYear] ?? row.class_year : ""].filter(Boolean).join(" · "),
  };
}

export function hashLive(data: HashLiveRpc): HashLive {
  const open = Array.isArray(data.openApplicationIds) ? data.openApplicationIds.filter((id) => typeof id === "string") : [];
  const sealed = Array.isArray(data.sealedApplicationIds) ? data.sealedApplicationIds.filter((id) => typeof id === "string") : [];
  const released = new Set([...open, ...sealed]);
  const presenting = data.presenting && released.has(data.presenting.id) ? { ...hashBallotApplicant(data.presenting), decided: null } : null;
  const shown = data.applicationId && released.has(data.applicationId) ? data.applicationId : null;
  return {
    presentingId: presenting?.id ?? null,
    presenting,
    applicationId: shown,
    ...(data.stage === null || typeof data.stage === "string" ? { stage: data.stage } : {}),
    notes: shown && Array.isArray(data.notes) ? data.notes : [],
    openApplicationIds: open,
    sealedApplicationIds: sealed,
  };
}

type PollOutcome = "ok" | "signed-out" | "failed";
type HashRead<T> = PromiseLike<T> & { abortSignal?: (signal: AbortSignal) => PromiseLike<T> };
type HashLiveClient = {
  rpc: (name: "member_hash_live", args: { target_cycle_id: string | null; target_application_id: string }) => HashRead<{ data: unknown; error: { code?: string } | null }>;
};

// The phone serializes polls so stale replies can't reopen a sealed ballot.
// Give each Supabase read a deadline so a stalled connection releases the next poll.
export function timedHashRead<T>(request: HashRead<T>) {
  return request.abortSignal && typeof AbortSignal.timeout === "function" ? request.abortSignal(withDeadline(null)) : request;
}

// Phones call member_hash_live straight from the browser, so a room of polling
// laptops costs the site's server nothing. 28000 is a missing or inactive sign-in
// and 42501 a lost seat on this ballot; another poll will not fix either.
export async function pollHashLive(client: HashLiveClient, cycleId?: string, applicationId?: string): Promise<{ outcome: PollOutcome; live: HashLive | null }> {
  try {
    const { data, error } = await timedHashRead(client.rpc("member_hash_live", { target_cycle_id: cycleId ?? null, target_application_id: applicationId ?? "" }));
    if (error) return { outcome: error.code === "28000" || error.code === "42501" ? "signed-out" : "failed", live: null };
    if (!data || typeof data !== "object" || (cycleId && "cycleId" in data && data.cycleId !== cycleId)) return { outcome: "failed", live: null };
    return { outcome: "ok", live: hashLive(data as HashLiveRpc) };
  } catch {
    return { outcome: "failed", live: null };
  }
}
