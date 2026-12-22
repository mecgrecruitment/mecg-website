import type { Row, SummaryRow, Workspace } from "../../../lib/outreach/contract.ts";

// The Send view is one queue. Every approved company is in exactly one state.
export const sendGroups = [
  { key: "ready", title: "Ready to send", act: true, step: 4 },
  { key: "failed", title: "Didn’t send", act: true, step: 0 },
  { key: "accept", title: "To accept", act: true, step: 1 },
  { key: "attach", title: "Needs PDF", act: true, step: 3 },
  { key: "blocked", title: "Doesn’t match approval", act: true, step: 0 },
  { key: "requested", title: "Queued", act: false, step: 0 },
  { key: "sending", title: "Sending", act: false, step: 0 },
  { key: "preparing", title: "Preparing", act: false, step: 2 },
  { key: "followup", title: "Follow-up ready", act: true, step: 5 },
  { key: "followup_queued", title: "Follow-up queued", act: false, step: 0 },
  { key: "hold", title: "On hold", act: false, step: 0 },
  { key: "sent", title: "Sent", act: false, step: 6 },
] as const;
export type SendState = (typeof sendGroups)[number]["key"];
type Entry = Pick<Row | SummaryRow, "stage" | "reason" | "respondedAt" | "enrollment" | "approval" | "dispatch" | "followUp">;
export function sendState(r: Entry): SendState | null {
  if (!r.approval) return null;
  const d = r.dispatch;
  if (!d) {
    if (r.stage !== "Approved") return null;
    return r.approval.senderApproverId || r.approval.confirmations > 0 ? "preparing" : "accept";
  }
  if (d.state === "sending") return "sending";
  if (d.state === "sent") {
    const f = r.followUp;
    if (f) {
      if (f.state === "requested" || f.state === "sending") return "followup_queued";
      const followUpActive =
        !r.respondedAt &&
        (r.stage === "Enrolled" ||
          (r.stage === "Paused" && (r.enrollment?.outOfOffice || r.reason === "Holiday pause")));
      if (followUpActive && ["ready", "failed", "blocked"].includes(f.state)) return "followup";
    }
    return "sent";
  }
  if (r.stage !== "Enrolled") return "hold";
  return d.state === "drafting" ? "preparing" : d.state;
}
const steps = (a: { step: number }, b: { step: number }) => a.step - b.step;
export const sendSteps = sendGroups.filter((g) => g.step > 0).sort(steps);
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
