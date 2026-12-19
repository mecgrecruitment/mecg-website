import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { loadRecruitmentRoster } from "@/app/admin/recruitment-dashboard-data";
import { commandApplicantsFor, COMMAND_APPLICANT_LIMIT } from "@/components/workspace/command-applicants";

const headers = { "Cache-Control": "private, no-store" };

// Applicants for the ⌘K menu in the selected cohort. The same blind rules as
// the roster on Home: a Hash-panel-only viewer gets applicant codes and no
// contact, and a member without recruitment access gets no applicants at all.
// The list is read when the menu opens, never with the page.
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const cycleId = new URL(request.url).searchParams.get("cycleId")?.trim() ?? "";
  if (!cycleId || cycleId.length > 240) return NextResponse.json({ error: "Choose a cohort." }, { status: 400, headers });
  if (!hasPermission(user.memberships, cycleId, "WORKSPACE_ACCESS")) return NextResponse.json({ error: "Not found." }, { status: 404, headers });
  const canOperate = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS");
  const canPanel = hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS");
  const canManageCycle = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  if (!canOperate && !canPanel) return NextResponse.json({ blind: false, applicants: [], truncated: false }, { headers });
  // Same definition as the dossier and the roster: a panel-only viewer reviews blind.
  const blind = canPanel && !canManageCycle && !canOperate;
  try {
    const rows = await loadRecruitmentRoster(await createClient(), cycleId, false, blind);
    return NextResponse.json(commandApplicantsFor(rows, blind, COMMAND_APPLICANT_LIMIT), { headers });
  } catch (error) {
    console.error("workspace applicants unavailable", error);
    return NextResponse.json({ error: "Applicants could not be loaded." }, { status: 500, headers });
  }
}
