import { notFound } from "next/navigation";
import WorkspaceFrame from "@/components/workspace-frame";
import WorkspaceNavigator, { type WorkspaceNavCycle } from "@/components/workspace-navigator";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";

// The real shell (skip link, navigator, one command menu) around a synthetic page. The layout that
// normally renders it is not re-rendered when only the search params change, and this page is
// rendered once per navigation, so a spec can change the cohort with history.pushState and observe
// what the shell does by itself.
export default async function ShellHarness({ searchParams }: { searchParams: Promise<{ cycleId?: string }> }) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const { cycleId = "live-cycle" } = await searchParams;
  const board = { canRecruitmentOperations: true, canHashPanel: false, canManageCycle: true, isBoard: true, isOwner: false, votingOpen: false };
  const member = { canRecruitmentOperations: false, canHashPanel: false, canManageCycle: false, isBoard: false, isOwner: false, votingOpen: false };
  const cycles: WorkspaceNavCycle[] = [
    { id: "live-cycle", name: "Current cohort", status: "In process", facts: board },
    { id: "member-cycle", name: "Member-only cohort", status: "In process", facts: member },
  ];
  const rendered = cycles.some((cycle) => cycle.id === cycleId) ? cycleId : "live-cycle";
  return <WorkspaceFrame sidebar={<WorkspaceNavigator
    cycles={cycles}
    renderedCycleId={rendered}
    context={{ hasSpeedDatingRound: true, hasGroupCaseWork: false, isScreeningReviewer: true, openScreeningCount: 3, hasGradingEvent: false }}
    leadsProject={false}
    account="Synthetic Officer"
    signOut={<button type="button" className="workspace-sign-out">Sign out</button>}
  />}>
    <main className="workspace-stack">
      <h1>Synthetic shell page</h1>
      <p>One shell, one command menu.</p>
      <button type="button">First control in the page</button>
      <HarnessReady />
    </main>
  </WorkspaceFrame>;
}
