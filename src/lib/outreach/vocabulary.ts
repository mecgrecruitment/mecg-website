// Shared with the desk. Keep the validation schemas on the server.
import type { Actor, Project } from "./policy.ts";
import type { Approval, Row } from "./contract.ts";
export const lines = ["product", "data", "automation", "operations", "diligence"] as const;
export const packets = ["Software & Engineering", "Strategy & Supply Chain"] as const;
export const tiers = ["A", "B", "C", "H", "X", "Community"] as const;
export const stages = [
  "Review",
  "Approved",
  "Enrolled",
  "Paused",
  "Replied",
  "Bounced",
  "Opted out",
  "Call booked",
  "Scoped",
  "Won",
  "Lost",
  "Cut",
  "Closed",
] as const;
export const humanStages = ["Call booked", "Scoped", "Won", "Lost"] as const;
export const roles = ["admin", "vp", "pm"] as const;
export const sectorKinds = [
  "company",
  "consultancy",
  "agency",
  "law",
  "investor",
  "nonprofit",
  "unknown",
] as const;
export const lockableKeys = [
  "kind",
  "sector",
  "service",
  "depth",
  "website",
  "liveOn",
  "evidence",
  "activity",
  "projectIdea",
  "weeks",
  "measure",
  "stop",
  "staff",
  "staffSource",
  "funding",
  "trigger",
  "michigan",
  "reason",
  "judgment",
] as const;
export const columns = [
  "company",
  "stage",
  "tier",
  "score",
  "service",
  "owner",
  "pm",
  "packet",
  "status",
  "next",
  "source",
  "updated",
] as const;
export function canEdit(actor: Actor, row: Pick<Row, "choices">) {
  return actor.role !== "pm" || row.choices.pm === actor.id;
}
export function lookupStage(r: Pick<Row, "stage" | "respondedAt" | "enrollment">) {
  return (
    !r.respondedAt &&
    ["Review", "Closed", "Bounced"].includes(r.stage) &&
    (!r.enrollment || ["finished", "stopped", "failed"].includes(r.enrollment.status))
  );
}
export const blankProject: Project = {
  scope: "",
  size: "",
  paidFit: "Unknown",
  kickoff: "",
  callAt: "",
  outcome: "",
};
// Shared by the Send button and the server, so both apply the same rule.
export function maySend(actor: Actor, approval: Approval | null) {
  return !!approval && (actor.principal || (actor.approver && approval.senderApproverId === actor.id));
}
