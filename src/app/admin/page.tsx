import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import SetupForm from "./setup-form";
import { AddApplicantForm } from "./rush-controls";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import PipelineBoard from "./pipeline-board";
import CycleOverviewToggle from "./stage-breakdown-toggle";
import RecruitmentActivity from "./recruitment-activity";
import WorkspaceRefresh from "@/components/workspace-refresh";
import { DECIDED_PIPELINE_STATUSES, PIPELINE_STATUSES } from "@/lib/workflow";
import { applicationStatusLabel, cycleStatusLabel, hashStageLabel } from "@/lib/labels";
import { currentHashStage } from "@/lib/hash-tally";
import { loadRecruitmentDashboard } from "./recruitment-dashboard-data";

export const metadata: Metadata = { title: "Recruitment" };

const submittedDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Detroit",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export default async function AdminDashboard() {
  const user = await requireAdmin();
  const cycleId = await selectWorkspaceCycle(user.memberships, ["RECRUITMENT_OPERATIONS", "HASH_PANEL_ACCESS"]);
  const supabase = await createClient();
  if (!cycleId) {
    const { count, error } = await supabase.from("rush_cycles").select("id", { count: "exact", head: true });
    if (error) throw error;
    if (count) redirect("/member");
    return (
      <main className="workspace-stack mx-auto flex max-w-5xl flex-col">
        <WorkspaceHeader eyebrow="Setup" title="MECG rush setup" description={`Signed in as ${user.name}`} />
        <SetupForm />
      </main>
    );
  }
  const canOperate = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS");
  const now = new Date();
  const { cycle, applications, agenda, summary } = await loadRecruitmentDashboard(supabase, cycleId, canOperate, now);
  if (!cycle) redirect("/member");
  const canManage = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  const canReadReport = canManage && (cycle.status === "CLOSED" || cycle.status === "ARCHIVED");
  const hashStage = canManage || hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS")
    ? currentHashStage(cycle) : null;
  const stageCounts = new Map<string, number>();
  let decidedCount = 0;
  for (const application of applications) {
    stageCounts.set(application.status, (stageCounts.get(application.status) ?? 0) + 1);
    if (DECIDED_PIPELINE_STATUSES.has(application.status)) decidedCount++;
  }
  const stages = [
    ...PIPELINE_STATUSES.filter((status) => !DECIDED_PIPELINE_STATUSES.has(status)).map((status) => ({
      key: status,
      label: applicationStatusLabel(status),
      count: stageCounts.get(status) ?? 0,
      href: `/admin?filter=${status}#applicants`,
    })),
    { key: "DECIDED", label: "Decided or withdrawn", count: decidedCount, href: "/admin?filter=DECIDED#applicants" },
  ];

  return (
    <main className="workspace-stack recruitment-dashboard mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`}
        title="Recruitment"
        action={<>
          <WorkspaceRefresh />
          {canReadReport && <Link href={withWorkspaceCycle("/admin/settings#cycle-report", cycleId)} className="button-secondary recruitment-report-link">Cycle report</Link>}
          {canOperate && <Link href={withWorkspaceCycle("/admin/events/new", cycleId)} className="button-secondary recruitment-new-event">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8 2v12M2 8h12" /></svg>
            Schedule event
          </Link>}
          <CycleOverviewToggle />
          {hashStage && <Link href={withWorkspaceCycle("/admin/hash/deliberate", cycleId)} className="recruitment-room-link"
            title={`${hashStageLabel(hashStage)} Hash is in session`}>
            <span className="recruitment-room-live" aria-hidden="true" />
            Open Hash room
            <span className="sr-only"> · {hashStageLabel(hashStage)} Hash is in session</span>
          </Link>}
        </>}
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin" />
      <div className="recruitment-layout">
        <section className="recruitment-overview" aria-label="Cycle overview" id="recruitment-distribution">
          <div>
            <div className="recruitment-overview-heading">
              <h2>Applicants by stage</h2>
              <span>{applications.length} submitted</span>
            </div>
            <nav className="recruitment-stages" aria-label={`${applications.length} applicants by stage`}>
              {stages.map((stage) => (
                <a data-roster-queue key={stage.key} href={withWorkspaceCycle(stage.href, cycleId)}
                  className="recruitment-stage" data-attention={stage.key === "FINAL_REVIEW" && stage.count > 0 ? "" : undefined}
                  data-empty={stage.count === 0 ? "" : undefined}>
                  <span>{stage.label}</span>
                  <progress aria-hidden="true" value={stage.count} max={applications.length || 1} />
                  <strong>{stage.count}</strong>
                </a>
              ))}
            </nav>
            {canOperate && <Link className="recruitment-referrals" href={withWorkspaceCycle("/admin/referrals", cycleId)}>
              Referrals{summary && " · " + summary.referralCount} <span aria-hidden="true">↗</span>
            </Link>}
          </div>
          <RecruitmentActivity cycleId={cycleId} agenda={agenda} summary={summary} canOperate={canOperate} />
        </section>
        <div className="recruitment-main">
          <PipelineBoard
            blind={!canOperate}
            applications={applications.map((application) => ({
              ...application,
              submittedLabel: submittedDate.format(new Date(application.submittedAt)),
            }))}
            canOperate={canOperate}
            canAdvance={canManage}
            cycleId={cycle.id}
          />
          {canOperate && <details className="recruitment-manual">
            <summary>Add an applicant manually</summary>
            <p className="mb-4 text-sm text-muted">Use this when someone cannot submit the standard application.</p>
            <AddApplicantForm cycleId={cycle.id} />
          </details>}
        </div>
      </div>
    </main>
  );
}
