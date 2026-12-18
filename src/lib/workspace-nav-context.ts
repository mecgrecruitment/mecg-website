import "server-only";

import { loadWorkspaceContext } from "@/lib/workspace-context";
import { leadsAnyProject } from "@/lib/engagement/lead-nav";
import type { WorkspaceNavContext } from "@/lib/workspace-navigation";

// The task-driven part of the navigation for one cohort: shared by the layout's
// first render and by the endpoint the client asks when the person switches
// cohort or finishes a task, so the two can never disagree.
export async function loadWorkspaceNavContext(cycleId: string): Promise<{ context: WorkspaceNavContext; leadsProject: boolean }> {
  const [{ data }, leadsProject] = await Promise.all([loadWorkspaceContext(cycleId), leadsAnyProject()]);
  const context = data?.cycleId === cycleId ? data : null;
  return {
    leadsProject,
    context: {
      hasSpeedDatingRound: context?.hasSpeedDatingRound ?? false,
      hasGroupCaseWork: context?.hasGroupCaseWork ?? false,
      isScreeningReviewer: context?.isScreeningReviewer ?? false,
      openScreeningCount: context?.openScreeningCount ?? 0,
      hasGradingEvent: context?.hasGradingEvent ?? false,
    },
  };
}
