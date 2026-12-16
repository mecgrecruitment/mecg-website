import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { canVoteInStage, HASH_STAGES, readPrivateSplit } from "@/lib/hash-tally";
import { createClient } from "@/lib/supabase/server";
import { workspaceCycleSelection } from "@/lib/workspace-cycle-url";

const headers = { "Cache-Control": "private, no-store" };
function unavailable(status: number) {
  return NextResponse.json({ error: "Private tally unavailable" }, { status, headers });
}

export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) return unavailable(401);
  const params = request.nextUrl.searchParams;
  const selection = workspaceCycleSelection(params);
  const applicationId = params.get("applicationId");
  const stageParam = params.get("stage");
  const stage = stageParam === "FINAL" ? stageParam : HASH_STAGES.find((value) => value === stageParam);
  if (selection.kind !== "selected" || !applicationId || applicationId.length > 240 || applicationId.trim() !== applicationId
    || !stage || params.getAll("applicationId").length !== 1 || params.getAll("stage").length !== 1) return unavailable(400);
  const { cycleId } = selection;
  const memberBallot = user.memberships.some((m) =>
    m.active && m.cycleId === cycleId && m.role === "MEMBER" && canVoteInStage(m.role, stage),
  );
  if (!user.active || (!memberBallot && !hasPermission(user.memberships, cycleId, "MANAGE_CYCLE"))) return unavailable(403);

  // The caller's own database session must match a pinned profile on every
  // read, even if the room was rendered before their access was revoked.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hash_live_split", {
    target_cycle_id: cycleId, target_application_id: applicationId, expected_stage: stage,
  });
  if (error) return unavailable(error.code === "42501" ? 403 : 502);
  if (data === null) return unavailable(409);
  const split = readPrivateSplit(data, { cycleId, applicationId, stage });
  if (!split) return unavailable(502);
  return NextResponse.json(split, { headers });
}
