import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { applicationStatusLabel, cycleStatusLabel, hashStageLabel } from "@/lib/labels";
import { canVoteInStage, currentHashStage, HASH_STAGE_RULES } from "@/lib/hash-tally";
import WorkspaceHeader from "@/components/workspace-header";
import { initialBallotVotes, pollHashLive } from "@/lib/hash-live";
import HashBallot from "./hash-ballot";

export const metadata: Metadata = { title: "Hash" };

export default async function MemberHashPage() {
  const user = await requireMember();
  const cycleMembership = await selectWorkspaceMembership(user, ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"]);
  if (!cycleMembership) return null;
  const { cycleId, cycle } = cycleMembership;
  const supabase = await createClient();
  // The ballot payload never includes counts. Approved observers can request
  // them separately for an open ballot, with a fresh check on each request.
  const { data: cycleRow, error: cycleError } = await supabase.from("rush_cycles").select("hash_stage,hash_quorum,status").eq("id", cycleId).single();
  if (cycleError) throw cycleError;
  const stage = currentHashStage(cycleRow);
  const stageName = stage ? `${hashStageLabel(stage)} hash` : "Hash";

  const header = (
    <>
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`}
        title={stageName}
        description="Your choices stay private. The facilitator opens each ballot."
      />
    </>
  );

  if (!stage || !canVoteInStage(cycleMembership.role, stage)) {
    return (
      <main className="workspace-stack mx-auto flex max-w-4xl flex-col">
        {header}
        <section>
          <p className="rounded-xl border-[1.5px] border-dashed border-line p-6 text-sm text-muted">
            {stage
              ? `The ${hashStageLabel(stage)} hash is a board and recruitment committee vote.`
              : "The board has not started this Hash stage yet."}
          </p>
        </section>
      </main>
    );
  }

  const [{ live }, { data: votes, error: votesError }, observer] = await Promise.all([
    pollHashLive(supabase, cycleId),
    supabase.from("hash_votes").select("application_id,vote,note").eq("cycle_id", cycleId).eq("voter_id", user.id).eq("stage", stage),
    supabase.rpc("can_view_hash_live_split", { target_cycle_id: cycleId }),
  ]);
  if (!live) throw new Error("Could not load this Hash ballot.");
  if (votesError) throw votesError;
  const quorum = cycleRow.hash_quorum ?? 0;
  const outcomeCopy = stage === "FINAL"
    ? "At least 60% Yes means an offer. A lower share means no offer."
    : `At least 60% Yes sends the applicant to ${applicationStatusLabel(HASH_STAGE_RULES[stage].pass)}. A lower share ends their application.`;
  // Never put a sealed choice, a closed roster or the presenter's cursor in
  // the client payload. The phone confirms openings again before rendering.
  const initial = initialBallotVotes(live, stage, votes ?? []);

  return (
    <main className="workspace-stack mx-auto flex max-w-4xl flex-col">
      {header}
      <HashBallot
        key={`${cycleId}:${stage}`}
        cycleId={cycleId}
        stage={stage}
        votes={initial.votes}
        showPortrait={!(hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS") &&
          !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS"))}
        privateQuorum={!observer.error && observer.data === true ? quorum : undefined}
        restoreVoterId={initial.checkEarlierVotes ? user.id : undefined}
        rules={`${quorum ? `Quorum is ${quorum} vote${quorum === 1 ? "" : "s"} per applicant.` : "The ballot needs quorum."} ${outcomeCopy} Unsure counts toward quorum but does not count as Yes.`}
      />
    </main>
  );
}
