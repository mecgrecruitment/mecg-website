import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { selectWorkspaceMembership, requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import Link from "@/components/workspace-link";
import WorkspaceHeader from "@/components/workspace-header";
import { requireMember } from "@/lib/auth";
import { isGroupCaseRoster, type GroupCaseRoster as Roster } from "@/lib/group-case-roster";
import { cycleStatusLabel } from "@/lib/labels";
import { screeningRpc } from "@/lib/screening-rpc";
import { createClient } from "@/lib/supabase/server";
import GroupCaseRoster from "./group-case-roster";
import { GROUP_CASE_VISIBLE_STATUSES, groupCaseWorkspaceState } from "./workspace-state";

export default async function GroupCaseWorkspace({ focusedReview = false, rosterFromQueue }: {
  focusedReview?: boolean;
  rosterFromQueue?: Roster | null;
}) {
  const user = await requireMember();
  const membership = await selectWorkspaceMembership(user, ["MEMBER", "BOARD", "PANEL", "OWNER"]);
  const cycleId = membership?.cycleId ?? await requestedWorkspaceCycleId();
  // Committee-only accounts reach this page from the nav but cannot grade; a
  // blank page reads as a crash, so say what is going on.
  if (!membership) {
    return (
      <main className="workspace-stack mx-auto flex max-w-3xl flex-col">
        <section className="rounded-xl bg-white p-6 inset-ring inset-ring-line">
          <h1 className="text-xl font-semibold text-mecg-navy">Group Case grading is for members</h1>
          <p className="mt-2 text-sm leading-6 text-muted">Your account has the Recruitment Committee role only. Ask an owner to add the Member role if you are grading tonight.</p>
          <Link href={withWorkspaceCycle("/member", cycleId)} className="button-secondary mt-5 inline-flex">Return to My work</Link>
        </section>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: round, error: roundError } = await supabase
    .from("rounds")
    .select("id, status, closes_at")
    .eq("cycle_id", membership.cycleId)
    .eq("kind", "GROUP_CASE")
    .in("status", [...GROUP_CASE_VISIBLE_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (roundError) throw roundError;

  let roster = rosterFromQueue?.roundId === round?.id ? rosterFromQueue ?? null : null;
  if (round && !roster) {
    const result = await screeningRpc<unknown>(supabase, "group_case_roster_v2", { target_round_id: round.id });
    if (result.error) throw new Error(result.error.message);
    if (!isGroupCaseRoster(result.data)) throw new Error("The Group Case workspace could not be loaded. Try again shortly.");
    roster = result.data;
  }

  const workspaceState = round ? groupCaseWorkspaceState(round) : null;

  return (
    <main className="workspace-stack mx-auto flex max-w-5xl flex-col">
      <WorkspaceHeader
        eyebrow={`${membership.cycle.name} · ${cycleStatusLabel(membership.cycle.status)}`}
        title="Group Case"
        description={workspaceState?.kind === "active" ? "Save what you observed, then check whether your review qualifies." : workspaceState?.detail ?? "Review Group Case observations and requirements."}
      />
      {roster ? (
        <GroupCaseRoster
          key={roster.roundId}
          initial={roster}
          focusedReview={focusedReview}
          readOnlyReason={workspaceState?.kind === "read-only" ? workspaceState.detail : undefined}
          calibrationHref={focusedReview ? null : withWorkspaceCycle(
            `/member/calibration/${encodeURIComponent(roster.roundId)}?return=/member/group-case`, cycleId)}
        />
      ) : (
        <section className="rounded-xl bg-white p-6 inset-ring inset-ring-line">
          <h2 className="text-xl font-semibold text-mecg-navy">No Group Case round is ready</h2>
          <p className="mt-2 text-sm leading-6 text-muted">This workspace appears after the Board publishes the round.</p>
          <Link href={withWorkspaceCycle("/member", cycleId)} className="button-secondary mt-5 inline-flex">Return to My work</Link>
        </section>
      )}
    </main>
  );
}
