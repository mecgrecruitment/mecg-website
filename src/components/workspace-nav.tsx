// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/authorization";
import { selectAuthorizedCycleId } from "@/lib/cycles";
import { canVoteInStage, currentHashStage } from "@/lib/hash-tally";
import { cycleStatusLabel } from "@/lib/labels";
import { requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import { loadWorkspaceNavContext } from "@/lib/workspace-nav-context";
import WorkspaceNavigator, { type WorkspaceNavCycle } from "./workspace-navigator";
import LogoutButton from "./logout-button";

// The single navigation for the private workspace, mounted once by the admin and
// member layouts. Pages no longer mount it or say which link is current: the
// sidebar reads the pathname. Capability gating lives in workspace-navigation.ts.
//
// A layout does not re-render when the search params change, so this component
// sends the capability flags of every cohort the person can open, plus the task
// context of the cohort it rendered for. When the URL names another cohort the
// sidebar reads that cohort's task context from /api/member/workspace/nav; it
// never re-renders the layout for it.
export default async function WorkspaceNav() {
  const user = await currentUser();
  if (!user) return null;
  const openable = Array.from(new Set(user.memberships
    .filter((membership) => hasPermission(user.memberships, membership.cycleId, "WORKSPACE_ACCESS"))
    .map((membership) => membership.cycleId)));
  if (!openable.length) return null;

  const requested = await requestedWorkspaceCycleId();
  if (requested && !openable.includes(requested)) notFound();
  // The cohort that carries the most capability opens first, so an officer is
  // not shown a member-only view because a newer cohort exists.
  const preferred: Permission[] = ["RECRUITMENT_OPERATIONS", "HASH_PANEL_ACCESS", "WORKSPACE_ACCESS"];
  const cycleId = requested ?? preferred.map((permission) => selectAuthorizedCycleId(user.memberships, permission)).find(Boolean) ?? openable[0];

  const cycles: WorkspaceNavCycle[] = openable.map((id) => {
    const can = (permission: Permission) => hasPermission(user.memberships, id, permission);
    const roles = user.memberships.filter((membership) => membership.active && membership.cycleId === id);
    const membership = roles[0]!;
    return {
      id,
      name: membership.cycle.name,
      status: cycleStatusLabel(membership.cycle.status),
      facts: {
        canRecruitmentOperations: can("RECRUITMENT_OPERATIONS"),
        canHashPanel: can("HASH_PANEL_ACCESS"),
        canManageCycle: can("MANAGE_CYCLE"),
        isBoard: roles.some((role) => ["BOARD", "OWNER"].includes(role.role)),
        isOwner: roles.some((role) => role.role === "OWNER"),
        // The link follows the open ballot, and only for roles that stage lets vote.
        votingOpen: roles.some((role) => {
          const stage = currentHashStage(role.cycle);
          return stage !== null && canVoteInStage(role.role, stage);
        }),
      },
    };
  });

  const { context, leadsProject } = await loadWorkspaceNavContext(cycleId);
  return (
    <WorkspaceNavigator
      cycles={cycles}
      renderedCycleId={cycleId}
      context={context}
      leadsProject={leadsProject}
      account={user.name}
      signOut={<LogoutButton className="workspace-sign-out" />}
    />
  );
}
