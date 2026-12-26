// design-owner: client:MECG because this is the club's recruitment workspace under docs/DESIGN.md
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import { requireAdmin } from "@/lib/auth";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { screeningRpc, type ScreeningOverview } from "@/lib/screening-rpc";
import { createClient } from "@/lib/supabase/server";
import StatusPill from "@/components/status-pill";
import ScreeningControls from "./screening-controls";
import ScreeningDisclosure from "./screening-disclosure";
import ScreeningRanking from "./screening-ranking";
import { statusLabel } from "@/lib/labels";
import { rankScreeningResults } from "./screening-result-groups";
import { lateSubmissionCount, rankingVisibility, screeningPacketsHidden } from "./screening-stage";

const REVIEWER_ROLES = ["RECRUITMENT_COMMITTEE", "BOARD", "OWNER"];
const TH = "px-4 py-3 text-sm font-semibold text-muted";

export default async function ScreeningAdminPage() {
  const user = await requireAdmin();
  const cycleId = await selectWorkspaceCycle(user.memberships, "RECRUITMENT_OPERATIONS");
  if (!cycleId) redirect("/member");
  const supabase = await createClient();
  const [{ data: overview, error }, { data: memberships, error: membershipsError }, { count: submittedCount, error: countError }] = await Promise.all([
    screeningRpc<ScreeningOverview>(supabase, "screening_admin_overview", { target_cycle_id: cycleId }),
    supabase.from("memberships").select("user_id,role,profiles!inner(display_name)").eq("cycle_id", cycleId).eq("active", true),
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("cycle_id", cycleId).not("status", "in", "(DRAFT,WITHDRAWN)"),
  ]);
  if (error) throw new Error(error.message);
  if (membershipsError) throw membershipsError;
  if (countError) throw countError;
  const isOwner = user.memberships.some((membership) => membership.cycleId === cycleId && membership.role === "OWNER");
  // has_cycle_capability drops the Recruitment Committee from screening once a
  // cycle is CLOSED or ARCHIVED; only Board and Owners can open this page then.
  const cycleStatus = user.memberships.find((membership) => membership.cycleId === cycleId)?.cycle.status ?? "";
  const cycleClosed = ["CLOSED", "ARCHIVED"].includes(cycleStatus);
  const panelists = new Set((memberships ?? []).filter((item) => item.role === "PANEL").map((item) => item.user_id));
  const members = [...new Map((memberships ?? [])
    .filter((item) => REVIEWER_ROLES.includes(item.role) && !panelists.has(item.user_id))
    .map((item) => [item.user_id, { id: item.user_id, name: item.profiles.display_name }])).values()];
  const packets = overview?.packets ?? [];
  const byStatus = (status: string) => packets.filter((packet) => packet.status === status);
  const approved = byStatus("APPROVED");
  const batch = overview && {
    id: overview.batchId,
    status: overview.status,
    releasedAt: overview.releasedAt ?? null,
    approved: approved.length,
    pending: byStatus("PENDING").length,
    rejected: byStatus("REJECTED").length,
    assigned: overview.assigned,
    submitted: overview.submitted,
    packets: packets.length,
    reviewsPerApplication: overview.reviewsPerApplication,
    reviewers: overview.reviewers.map(({ id, name, capacity, assigned, submitted }) => ({ id, name, capacity, assigned, submitted })),
    // Who holds each packet, so reassignment is not offered when it cannot succeed.
    packetHolders: overview.status === "PUBLISHED"
      ? packets.map(({ code, assignments }) => ({ code, assignments: assignments?.map(({ reviewerId, status }) => ({ reviewerId, status })) }))
      : [],
  };
  const packetsHidden = overview ? screeningPacketsHidden({ viewerId: user.id, reviewers: overview.reviewers, packetCount: packets.length, assigned: overview.assigned }) : false;
  const lateCount = overview ? lateSubmissionCount({ submittedCount: submittedCount ?? 0, packetCount: packets.length, packetsHidden }) : 0;
  const visibility = rankingVisibility({ status: overview?.status, releasedAt: overview?.releasedAt, isOwner });

  // Only packets that still need a decision go to the client approval queue.
  const queue = overview?.status === "DRAFT"
    ? packets.filter((packet) => packet.status !== "APPROVED").map(({ id, code, status, applicantName, content }) => ({ id, code, status, applicantName, content }))
    : [];
  const approvedList = overview?.status === "DRAFT" && approved.length > 0 && (
    <ScreeningDisclosure title="Approved" meta={approved.length}>
      <ul className="columns-2 gap-6 text-sm text-muted sm:columns-3">
        {approved.map((packet) => <li key={packet.id}><span className="font-mono text-xs text-mecg-navy">{packet.code}</span> {packet.applicantName}</li>)}
      </ul>
    </ScreeningDisclosure>
  );

  // The ranking renders only from results the RPC returned to this viewer.
  const ranked = overview?.status === "FROZEN" ? rankScreeningResults(overview.results ?? []) : [];
  const ranking = overview?.status === "FROZEN" && visibility !== "WITHHELD" && (
    <section aria-labelledby="internal-ranking" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="internal-ranking" className="text-xl font-semibold">Internal ranking</h2>
          <p className="mt-1 text-sm text-muted">{ranked.length} applicants by raw average · tied averages share a rank · open a row for scores, rubric and notes</p>
        </div>
        {ranked.length > 0 && (
          <Link href={withWorkspaceCycle("/admin/screening/calibrated", cycleId)} className="button-secondary text-sm">
            Reader-adjusted ranking
          </Link>
        )}
      </div>
      <ScreeningRanking applicants={ranked} />
    </section>
  );

  const applications = packets.length > 0 && (
    <ScreeningDisclosure title="Applications" meta={`${packets.length} in this batch · ${overview?.assigned ?? 0} reads assigned · ${overview?.submitted ?? 0} submitted`}>
      <div className="scroll-cue -mx-4 overflow-x-auto px-4 pb-1" tabIndex={0} role="region" aria-label="Applications in this batch">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className={TH}>Code</th>
              <th className={TH}>Applicant</th>
              <th className={TH}>Redaction</th>
              <th className={TH}>Readers</th>
            </tr>
          </thead>
          <tbody>
            {packets.map((packet) => (
              <tr key={packet.id} className="border-b border-line align-top">
                <td className="px-4 py-3 font-mono text-xs text-mecg-navy">{packet.code}</td>
                <td className="px-4 py-3">
                  <span className="text-sm font-semibold text-mecg-navy">{packet.applicantName ?? "Withheld until release"}</span>
                  {overview?.status !== "DRAFT" && (packet.content?.responses ?? []).length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-semibold text-muted">Responses</summary>
                      <div className="mt-2 space-y-3">{(packet.content?.responses ?? []).map((response, index) => <div key={`${packet.id}-${index}`}><h3 className="text-sm font-medium">{response.question}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{response.answer}</p></div>)}</div>
                    </details>
                  )}
                </td>
                <td className="px-4 py-3"><StatusPill tone={packet.status === "APPROVED" ? "neutral" : "orange"}>{statusLabel(packet.status)}</StatusPill></td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    {(packet.assignments ?? []).map((assignment) => (
                      <StatusPill key={assignment.reviewerId} tone={["SUBMITTED", "LOCKED"].includes(assignment.status) ? "navy" : assignment.status === "RECUSED" ? "orange" : "neutral"}>
                        {assignment.reviewerName} · {statusLabel(assignment.status)}
                      </StatusPill>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ScreeningDisclosure>
  );

  return (
    <main className="workspace-stack mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader
        eyebrow="Recruitment operations"
        title="Application review"
        description="Choose readers, approve the identity-free copies, assign review work, then close and review the internal ranking. Readers never see who wrote what."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/screening" />
      {packetsHidden && overview?.status !== "DRAFT" && <p className="text-sm text-muted">Applications are hidden while you are a reader in this batch.</p>}
      <ScreeningControls
        cycleId={cycleId}
        members={members}
        submittedCount={submittedCount ?? 0}
        batch={batch || undefined}
        queue={queue}
        approvedList={approvedList || undefined}
        lateCount={lateCount}
        packetsHidden={packetsHidden}
        canRelease={isOwner}
        cycleClosed={cycleClosed}
        ranking={ranking || undefined}
        applications={applications || undefined}
      />
    </main>
  );
}
