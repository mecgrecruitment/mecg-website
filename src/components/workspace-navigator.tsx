"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { currentWorkspaceHref, workspaceNavGroups, type WorkspaceNavFacts } from "@/lib/workspace-navigation";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import WorkspaceCycleSwitcher from "./workspace-cycle-switcher";
import WorkspaceSidebar from "./workspace-sidebar";

export type WorkspaceCycleFacts = Pick<WorkspaceNavFacts, "canRecruitmentOperations" | "canHashPanel" | "canManageCycle" | "isBoard" | "isOwner" | "votingOpen">;
export type WorkspaceNavCycle = { id: string; name: string; status: string; facts: WorkspaceCycleFacts };
export type WorkspaceNavContext = Pick<WorkspaceNavFacts, "hasSpeedDatingRound" | "hasGroupCaseWork" | "isScreeningReviewer" | "openScreeningCount" | "hasGradingEvent">;

const NO_CONTEXT: WorkspaceNavContext = { hasSpeedDatingRound: false, hasGroupCaseWork: false, isScreeningReviewer: false, openScreeningCount: 0, hasGradingEvent: false };

// Derives what the sidebar shows from the pathname and the cohort in the URL.
// The layout that mounts this is not re-rendered when the URL changes, so the
// server sends every openable cohort's capability flags and this picks one.
export default function WorkspaceNavigator({ cycles, renderedCycleId, context, leadsProject, account, signOut }: {
  cycles: readonly WorkspaceNavCycle[]; renderedCycleId: string; context: WorkspaceNavContext; leadsProject: boolean; account: string; signOut: ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const requested = [...searchParams.getAll("cycleId"), ...searchParams.getAll("cycle")][0] ?? null;
  const cycleId = requested !== null && cycles.some((cycle) => cycle.id === requested) ? requested : renderedCycleId;
  // Task links (screening, voting...) are only known for the rendered cohort, so
  // a different one asks the server for a fresh pass instead of guessing.
  const stale = cycleId !== renderedCycleId;
  useEffect(() => { if (stale) router.refresh(); }, [stale, cycleId, router]);
  const cycle = cycles.find((candidate) => candidate.id === cycleId) ?? cycles[0];
  const facts = useMemo<WorkspaceNavFacts>(() => ({ ...cycle.facts, ...(stale ? NO_CONTEXT : context), leadsProject }), [cycle, stale, context, leadsProject]);
  const plain = useMemo(() => workspaceNavGroups(facts), [facts]);
  const current = currentWorkspaceHref(pathname, plain.flatMap((group) => group.links));
  const groups = plain.map((group) => ({ label: group.label, links: group.links.map(([href, label]) => [withWorkspaceCycle(href, cycleId), label] as const) }));
  return <WorkspaceSidebar
    currentHref={current === null ? null : withWorkspaceCycle(current, cycleId)}
    groups={groups}
    cycle={cycle.name}
    account={account}
    switcher={cycles.length > 1 ? <WorkspaceCycleSwitcher cycleId={cycleId} cycles={cycles} /> : undefined}
    signOut={signOut}
  />;
}
