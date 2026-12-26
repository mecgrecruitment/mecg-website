import { NextRequest, NextResponse } from "next/server";
import { workspaceCycleSelection } from "@/lib/workspace-cycle-url";
import { rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { selectAuthorizedCycleId } from "@/lib/cycles";
import { createClient } from "@/lib/supabase/server";
import { readRoomSnapshot } from "@/lib/hash-tally";

// The deck polls this while the board presents. Counts stay board-side: the
// member phone calls rush.member_hash_live, which never carries a tally.
export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const selection = workspaceCycleSelection(request.nextUrl.searchParams);
  if (selection.kind === "invalid") return NextResponse.json({ error: "Invalid cohort selection" }, { status: 400 });
  const requested = selection.kind === "selected" ? selection.cycleId : null;
  const cycleId = selectAuthorizedCycleId(user.memberships, "HASH_PANEL_ACCESS", requested) ?? selectAuthorizedCycleId(user.memberships, "MANAGE_CYCLE", requested);
  if (!cycleId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const supabase = await createClient();
  // The stage, presenter and ballot must come from the same database snapshot.
  const { data, error } = await supabase.rpc("admin_hash_live", { target_cycle_id: cycleId });
  if (error) {
    return rpcErrorResponse(error, "Could not load the live tally");
  }
  const headers = { "Cache-Control": "no-store" };
  const snapshot = readRoomSnapshot(data);
  if (!snapshot) return NextResponse.json({ error: "Could not confirm the live tally" }, { status: 502, headers });
  return NextResponse.json(snapshot, { headers });
}
