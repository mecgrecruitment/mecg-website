import "server-only";

import { hasPermission } from "@/lib/authorization";
import { canVoteInStage, currentHashStage } from "@/lib/hash-tally";
import { leadsAnyProject } from "@/lib/engagement/lead-nav";
import { loadWorkspaceContext } from "@/lib/workspace-context";
import type { CurrentUser } from "@/lib/auth";
import { commandDestinations, type CommandAccess, type CommandDestination } from "./command-logic";

/**
 * Role and cycle gating for the command menu, computed the way WorkspaceNav
 * computes it so the two never disagree about what a person may open. Both
 * loaders it calls are request-cached, so mounting this beside WorkspaceNav
 * costs no extra queries.
 *
 * When the shell rewrite lands, WorkspaceNav should call the same function (or
 * both should read one shared list) so the sidebar and ⌘K cannot drift.
 */
export async function loadCommandDestinations(user: CurrentUser, cycleId: string): Promise<CommandDestination[]> {
  const [{ data: context }, leadsProject] = await Promise.all([loadWorkspaceContext(cycleId), leadsAnyProject()]);
  const current = context?.cycleId === cycleId ? context : null;
  const can = (permission: Parameters<typeof hasPermission>[2]) => hasPermission(user.memberships, cycleId, permission);
  const inCycle = user.memberships.filter((membership) => membership.active && membership.cycleId === cycleId);
  const access: CommandAccess = {
    canRecruitmentOperations: can("RECRUITMENT_OPERATIONS"),
    canManageCycle: can("MANAGE_CYCLE"),
    canHashPanel: can("HASH_PANEL_ACCESS"),
    isBoard: inCycle.some((membership) => ["BOARD", "OWNER"].includes(membership.role)),
    isOwner: inCycle.some((membership) => membership.role === "OWNER"),
    member: {
      hasSpeedDatingRound: current?.hasSpeedDatingRound ?? false,
      hasGroupCaseWork: current?.hasGroupCaseWork ?? false,
      votingOpen: user.memberships.some((membership) => {
        if (!membership.active || membership.cycleId !== cycleId) return false;
        const stage = currentHashStage(membership.cycle);
        return stage !== null && canVoteInStage(membership.role, stage);
      }),
      isScreeningReviewer: current?.isScreeningReviewer ?? false,
      openScreeningCount: current?.openScreeningCount ?? 0,
      hasGradingEvent: current?.hasGradingEvent ?? false,
      leadsProject,
    },
  };
  return commandDestinations(access, cycleId);
}
