"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, type ReactNode } from "react";
import { currentWorkspaceHref, workspaceNavGroups, type WorkspaceNavContext, type WorkspaceNavFacts } from "@/lib/workspace-navigation";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import CommandMenu from "./workspace/command-menu";
import { commandActions, commandDestinations } from "./workspace/command-logic";
import { parseCommandApplicants, type CommandApplicantsPayload } from "./workspace/command-applicants-payload";
import { useWorkspaceNavContext } from "./use-workspace-nav-context";
import WorkspaceCycleSwitcher from "./workspace-cycle-switcher";
import WorkspaceSidebar from "./workspace-sidebar";

export type WorkspaceCycleFacts = Pick<WorkspaceNavFacts, "canRecruitmentOperations" | "canHashPanel" | "canManageCycle" | "isBoard" | "isOwner" | "votingOpen">;
export type WorkspaceNavCycle = { id: string; name: string; status: string; facts: WorkspaceCycleFacts };
export type { WorkspaceNavContext };

async function fetchApplicants(cycleId: string): Promise<CommandApplicantsPayload> {
  const response = await fetch(`/api/member/workspace/applicants?cycleId=${encodeURIComponent(cycleId)}`, { credentials: "same-origin", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(String(response.status));
  const payload = parseCommandApplicants(await response.json());
  if (!payload) throw new Error("malformed");
  return payload;
}

// Derives what the sidebar shows from the pathname and the cohort in the URL.
// The layout that mounts this is not re-rendered when the URL changes, so the
// server sends every openable cohort's capability flags and this picks one. The
// task links of a cohort the layout did not render come from the nav endpoint
// (use-workspace-nav-context), never from a second render of the layout.
//
// The one command menu for every workspace page lives here too, because this is
// the one place that already knows the cohort and what the person may open.
export default function WorkspaceNavigator({ cycles, renderedCycleId, context: renderedContext, leadsProject: renderedLeadsProject, account, signOut }: {
  cycles: readonly WorkspaceNavCycle[]; renderedCycleId: string; context: WorkspaceNavContext; leadsProject: boolean; account: string; signOut: ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = [...searchParams.getAll("cycleId"), ...searchParams.getAll("cycle")][0] ?? null;
  const cycleId = requested !== null && cycles.some((cycle) => cycle.id === requested) ? requested : renderedCycleId;
  const { context, leadsProject } = useWorkspaceNavContext({ cycleId, renderedCycleId, initial: renderedContext, initialLeadsProject: renderedLeadsProject, pathname });
  const cycle = cycles.find((candidate) => candidate.id === cycleId) ?? cycles[0];
  const facts = useMemo<WorkspaceNavFacts>(() => ({ ...cycle.facts, ...context, leadsProject }), [cycle, context, leadsProject]);
  const plain = useMemo(() => workspaceNavGroups(facts), [facts]);
  const current = currentWorkspaceHref(pathname, plain.flatMap((group) => group.links));
  const groups = plain.map((group) => ({ label: group.label, links: group.links.map(([href, label]) => [withWorkspaceCycle(href, cycleId), label] as const) }));

  const destinations = useMemo(() => commandDestinations({
    canRecruitmentOperations: facts.canRecruitmentOperations,
    canManageCycle: facts.canManageCycle,
    canHashPanel: facts.canHashPanel,
    isBoard: facts.isBoard,
    isOwner: facts.isOwner,
    member: { hasSpeedDatingRound: facts.hasSpeedDatingRound, hasGroupCaseWork: facts.hasGroupCaseWork, votingOpen: facts.votingOpen, isScreeningReviewer: facts.isScreeningReviewer, openScreeningCount: facts.openScreeningCount, hasGradingEvent: facts.hasGradingEvent, leadsProject: facts.leadsProject },
  }, cycleId), [facts, cycleId]);
  const actions = useMemo(() => commandActions({ canRecruitmentOperations: facts.canRecruitmentOperations }, cycleId), [facts.canRecruitmentOperations, cycleId]);
  const loadApplicants = useCallback(() => fetchApplicants(cycleId), [cycleId]);
  const applicantHref = useMemo(() => `/admin/applications/{id}?${new URLSearchParams({ returnTo: withWorkspaceCycle("/admin", cycleId), cycleId })}`, [cycleId]);

  return <WorkspaceSidebar
    currentHref={current === null ? null : withWorkspaceCycle(current, cycleId)}
    groups={groups}
    cycle={cycle.name}
    account={account}
    search={<CommandMenu destinations={destinations} actions={actions} loadApplicants={loadApplicants} applicantsKey={cycleId} applicantHref={applicantHref} triggerClassName="ws-command-trigger workspace-rail-search" />}
    switcher={cycles.length > 1 ? <WorkspaceCycleSwitcher cycleId={cycleId} cycles={cycles} /> : undefined}
    signOut={signOut}
  />;
}
