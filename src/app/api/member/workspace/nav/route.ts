import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { loadWorkspaceNavContext } from "@/lib/workspace-nav-context";

// Task links (screening count, Speed Dating, Group Case, live event) for one
// cohort. The workspace layout is not re-rendered when the cohort in the URL
// changes, so the sidebar asks for the cohort it is showing. The capability
// flags do not come from here: they are already in the layout for every cohort.
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const cycleId = new URL(request.url).searchParams.get("cycleId")?.trim() ?? "";
  if (!cycleId || cycleId.length > 240) return NextResponse.json({ error: "Choose a cohort." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (!hasPermission(user.memberships, cycleId, "WORKSPACE_ACCESS")) return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const { context, leadsProject } = await loadWorkspaceNavContext(cycleId);
  return NextResponse.json({ cycleId, context, leadsProject }, { headers: { "Cache-Control": "private, no-store" } });
}
