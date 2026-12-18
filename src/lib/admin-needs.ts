import { withWorkspaceCycle } from "./workspace-cycle-url.ts";

export type NeedsItem = { key: string; href: string; count: number; label: string; detail: string };

type RoundLike = { id: string; name: string; status: string; total: number; open: number };

// A round is ready to close when it is running, has work assigned and none of it
// is still open.
export function roundsReadyToClose(rounds: readonly RoundLike[]) {
  return rounds.filter((round) => round.status === "ACTIVE" && round.total > 0 && round.open === 0);
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

// What the Board has to act on beyond its own assigned work. Each entry comes
// from a query the destination page already runs; nothing here is a new metric.
export function boardNeedsItems({ cycleId, waitingRequests, unpaidRequests, readyRounds, incidents }: {
  cycleId: string;
  // null means the viewer cannot see that source or it failed to load.
  waitingRequests: number | null;
  unpaidRequests: number | null;
  readyRounds: readonly RoundLike[] | null;
  incidents: number | null;
}): NeedsItem[] {
  const items: NeedsItem[] = [];
  if (waitingRequests) items.push({
    key: "budget-waiting", href: withWorkspaceCycle("/admin/budget", cycleId), count: waitingRequests,
    label: `${plural(waitingRequests, "Reimbursement request", "Reimbursement requests")} to decide`,
    detail: "Approve or deny what members submitted",
  });
  if (unpaidRequests) items.push({
    key: "budget-unpaid", href: withWorkspaceCycle("/admin/budget", cycleId), count: unpaidRequests,
    label: `${plural(unpaidRequests, "Approved request", "Approved requests")} not yet paid`,
    detail: "Record the payment once it goes out",
  });
  if (readyRounds?.length) items.push({
    key: "rounds-ready", href: withWorkspaceCycle("/admin/rounds", cycleId), count: readyRounds.length,
    label: `${plural(readyRounds.length, "Round", "Rounds")} ready to close`,
    detail: readyRounds.slice(0, 2).map((round) => round.name).join(", ") + (readyRounds.length > 2 ? "…" : "") + " · every evaluation is in",
  });
  if (incidents) items.push({
    key: "incidents", href: withWorkspaceCycle("/admin/provisioning", cycleId), count: incidents,
    label: `Account setup ${plural(incidents, "incident", "incidents")}`,
    detail: "Check the account before retrying",
  });
  return items;
}
