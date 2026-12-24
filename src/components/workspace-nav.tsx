import { outreachRole } from "@/lib/outreach/access";
import { notFound } from "next/navigation";
import { requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import { hasPermission } from "@/lib/authorization";
import { canVoteInStage, currentHashStage } from "@/lib/hash-tally";
import type { CurrentUser } from "@/lib/auth";
import { loadWorkspaceContext } from "@/lib/workspace-context";
import { leadsAnyProject } from "@/lib/engagement/lead-nav";
import { workspaceAdminTools, workspaceGroups, workspaceMemberTools, type WorkspaceNavLink } from "@/lib/workspace-navigation";
import { withWorkspaceCycle, workspacePermissionsForPath } from "@/lib/workspace-cycle-url";
import { cycleStatusLabel, memberRoleLabel } from "@/lib/labels";
import WorkspaceCycleSwitcher from "./workspace-cycle-switcher";
import WorkspaceSidebar from "./workspace-sidebar";
import LogoutButton from "./logout-button";


// The server builds one cycle-scoped destination list for navigation and search.
export default async function WorkspaceNav({
  user,
  cycleId,
  current,
}: {
  user: CurrentUser;
  cycleId: string;
  current: string;
}) {
  // One cycle-bound contract keeps live navigation state consistent and avoids
  // repeating independent screening, grading-event, and round queries on every
  // internal page. Safe defaults preserve role-based navigation if it fails.
  const requestedCycle = await requestedWorkspaceCycleId();
  if (requestedCycle && !hasPermission(user.memberships, requestedCycle, "WORKSPACE_ACCESS")) notFound();
  const [{ data: workspaceContext }, leadsProject] = await Promise.all([loadWorkspaceContext(cycleId), leadsAnyProject()]);
  const currentContext = workspaceContext?.cycleId === cycleId ? workspaceContext : null;
  const isScreeningReviewer = currentContext?.isScreeningReviewer ?? false;
  const openScreening = currentContext?.openScreeningCount ?? 0;
  const hasGradingEvent = currentContext?.hasGradingEvent ?? false;
  const hasSpeedDatingRound = currentContext?.hasSpeedDatingRound ?? false;
  const hasGroupCaseWork = currentContext?.hasGroupCaseWork ?? false;

  const can = (permission: Parameters<typeof hasPermission>[2]) => hasPermission(user.memberships, cycleId, permission);
  // The link follows the open ballot: a stage hash or the final vote at
  // decision lock, and only for the roles that stage lets vote.
  const votingOpen = user.memberships.some((membership) => {
    if (!membership.active || membership.cycleId !== cycleId) return false;
    const stage = currentHashStage(membership.cycle);
    return stage !== null && canVoteInStage(membership.role, stage);
  });
  const isBoard = user.memberships.some((membership) =>
    membership.active && membership.cycleId === cycleId && ["BOARD", "OWNER"].includes(membership.role));
  const isOwner = user.memberships.some((membership) =>
    membership.active && membership.cycleId === cycleId && membership.role === "OWNER");

  const recruitment: WorkspaceNavLink[] = [
    ...(can("RECRUITMENT_OPERATIONS")
      ? ([
        ["/admin", "Applicants"],
        ["/admin/screening", "Application review"],
        ["/admin/rounds", "Interviews"],
        ["/admin/referrals", "Referrals"],
      ] as const)
      : []),
    ...(!can("RECRUITMENT_OPERATIONS") && can("HASH_PANEL_ACCESS") ? [["/admin", "Overview"] as const] : []),
    ...(can("HASH_PANEL_ACCESS") || can("MANAGE_CYCLE") ? [["/admin/hash", "Hash & decisions"] as const] : []),
    ...(can("RECRUITMENT_OPERATIONS") ? [["/admin/messages", "Communications"] as const] : []),
  ];

  const active = user.memberships.filter((membership) => membership.active && membership.cycleId === cycleId);
  const canGrade = !isScreeningReviewer && active.some(({ role }) => role !== "RECRUITMENT_COMMITTEE");
  const myTools = workspaceMemberTools({
    hasSpeedDatingRound: canGrade && hasSpeedDatingRound,
    hasGroupCaseWork: canGrade && hasGroupCaseWork,
    votingOpen,
    isScreeningReviewer,
    openScreeningCount: openScreening,
    hasGradingEvent,
    leadsProject,
  });

  if (await outreachRole(user)) myTools.push(["/member/outreach", "Outreach"]);
  const adminTools = workspaceAdminTools({
    canRecruitmentOperations: can("RECRUITMENT_OPERATIONS"),
    canManageCycle: can("MANAGE_CYCLE"),
    isBoard,
    isOwner,
  });
  if (can("MANAGE_MEMBERSHIPS")) adminTools.push(["/admin/provisioning", "Account recovery"]);
  const scoped = (links: readonly WorkspaceNavLink[]): WorkspaceNavLink[] => links.map(([href, label]) => [withWorkspaceCycle(href, cycleId), label]);
  const allowed = workspacePermissionsForPath(current);
  const cycles = Array.from(new Map(user.memberships.filter((membership) => membership.active
    && allowed.some((permission) => hasPermission(user.memberships, membership.cycleId, permission)))
    .map((membership) => [membership.cycleId, { id: membership.cycleId, name: membership.cycle.name, status: cycleStatusLabel(membership.cycle.status) }])).values());
  return (
    <>
      <WorkspaceSidebar
        key={cycleId}
        current={current}
        home={withWorkspaceCycle("/member", cycleId)}
        cycle={active[0]?.cycle.name ?? "Current cycle"}
        account={user.name}
        role={Array.from(new Set(active.map(({ role }) => memberRoleLabel(role)))).join(" · ")}
        groups={workspaceGroups(recruitment, myTools, adminTools).map(({ label, links }) => ({ label, links: scoped(links) }))}
        switcher={cycles.length > 1 ? <WorkspaceCycleSwitcher cycleId={cycleId} cycles={cycles} /> : undefined}
        signOut={<LogoutButton className="workspace-sign-out" />}
      />
      <span id="workspace-content" tabIndex={-1} className="sr-only">Workspace content</span>
    </>
  );
}
