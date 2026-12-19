import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { requireMember } from "@/lib/auth";
import ScreeningAssignmentDesk from "./assignment-desk";

export default async function ScreeningAssignmentPage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const user = await requireMember();
  const cycleId = await selectWorkspaceCycle(user.memberships, "WORKSPACE_ACCESS");
  const { assignmentId } = await params;
  const cycleName = user.memberships.find((membership) => membership.active && membership.cycleId === cycleId)?.cycle.name;
  return <ScreeningAssignmentDesk assignmentId={assignmentId} cycleId={cycleId} cycleName={cycleName} />;
}
