import type { Row, SummaryRow, Workspace } from "../../../lib/outreach/contract.ts";

// Board approval is the permission to send, so there is nothing to accept,
// attach or press. Each approved company is in exactly one delivery state;
// the only action left is the emergency stop.
export const sendGroups = [
  { key: "queued", title: "Approved, waiting for a daily slot" },
  { key: "enrolled", title: "Enrolled, email 1 scheduled" },
  { key: "sent", title: "Sent" },
  { key: "stopped", title: "Stopped" },
] as const;
export type SendState = (typeof sendGroups)[number]["key"];
type Entry = Pick<Row | SummaryRow, "stage" | "respondedAt" | "enrollment" | "approval"> & {
  sent?: boolean;
  provider?: Row["provider"];
};
const stoppedStages = ["Paused", "Replied", "Bounced", "Opted out", "Closed", "Cut", "Lost"];
export function sendState(r: Entry): SendState | null {
  if (!r.approval && !r.enrollment) return null;
  const e = r.enrollment;
  if (!e) return r.stage === "Approved" ? "queued" : null;
  if (r.respondedAt || stoppedStages.includes(r.stage) || ["paused", "stopped", "failed"].includes(e.status))
    return "stopped";
  const sent = r.sent ?? !!r.provider?.sentAt;
  if (sent || e.status === "finished") return "sent";
  return "enrolled";
}
export function sendQueue(w: Workspace) {
  const order = new Map(sendGroups.map((g, i) => [g.key as string, i]));
  return w.rows
    .map((row) => ({ row, state: sendState(row) }))
    .filter((e) => e.state)
    .sort(
      (a, b) =>
        order.get(a.state!)! - order.get(b.state!)! ||
        (a.row.rank ?? Infinity) - (b.row.rank ?? Infinity) ||
        a.row.name.localeCompare(b.row.name),
    )
    .map((e) => e.row);
}
