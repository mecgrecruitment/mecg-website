import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import Link from "@/components/workspace-link";
import WorkspaceRefresh from "@/components/workspace-refresh";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { formatEasternDateTime } from "@/lib/date-time";
import { reportWorkspaceReadError, optionalWorkspaceRead } from "@/lib/workspace-read";
import { loadRecruitmentSummary } from "../recruitment-dashboard-data";
import { parseDeliverySummary } from "../messages/delivery-summary";
import { readCycleSnapshot } from "@/lib/cycle-settings";
import { cycleChecks, questionAccess } from "./cycle-review";
import { CloneCycleForm, CycleControls } from "../rush-controls";
import QuestionEditor from "./question-editor";
import { parseQuestions } from "./questions";
import CycleWindowForm from "./cycle-window-form";
import RecruitmentAnalyticsPanel from "./recruitment-analytics-panel";
import { parseRecruitmentAnalytics } from "./recruitment-analytics";
import { cycleStatusLabel } from "@/lib/labels";
import { screeningRpc } from "@/lib/screening-rpc";
import { loadStandingThresholds } from "@/lib/standing/server";
import StandingThresholdsForm from "./standing-thresholds-form";

export const metadata: Metadata = { title: "Cycle settings" };

export default async function SettingsPage() {
  const user = await requireAdmin();
  const cycleId = await selectWorkspaceCycle(user.memberships, "MANAGE_CYCLE");
  if (!cycleId || !hasPermission(user.memberships, cycleId, "MANAGE_CYCLE")) redirect("/admin");
  const supabase = await createClient();
  const now = new Date();
  const [cycleResult, settingsResult, submittedResult, analyticsResult, standingThresholds, progress, grants, deliveryResult] = await Promise.all([
    supabase.from("rush_cycles").select("id,name,status,opens_at,closes_at").eq("id", cycleId).single(),
    supabase.rpc("cycle_settings_snapshot", { target_cycle_id: cycleId }),
    // The RPC refuses edits once anyone has submitted; ask the same question up
    // front so the editor renders locked instead of failing on save.
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("cycle_id", cycleId).neq("status", "DRAFT"),
    screeningRpc<unknown>(supabase, "recruitment_analytics", { target_cycle_id: cycleId }),
    loadStandingThresholds(cycleId),
    optionalWorkspaceRead(cycleId, "rounds", loadRecruitmentSummary(supabase, cycleId, now, async () => null)),
    supabase.from("memberships").select("id,profiles!inner(active)", { count: "exact", head: true })
      .eq("cycle_id", cycleId).eq("active", true).eq("profiles.active", true),
    supabase.rpc("notification_delivery_summary", { target_cycle_id: cycleId }),
  ]);
  if (cycleResult.error) throw cycleResult.error;
  if (!cycleResult.data) redirect("/admin");
  const setup = settingsResult.error ? null : readCycleSnapshot(settingsResult.data, cycleResult.data);
  const cycle = setup ? { ...cycleResult.data, opens_at: setup.opensAt, closes_at: setup.closesAt } : cycleResult.data;
  const questions = setup ? parseQuestions(setup.questions) : null;
  const closed = cycle.status === "CLOSED" || cycle.status === "ARCHIVED";
  const report = analyticsResult.error ? null : parseRecruitmentAnalytics(analyticsResult.data);
  const analytics = report?.available === closed ? report : null;
  const delivery = deliveryResult.error ? null : parseDeliverySummary(deliveryResult.data);
  const questionState = questionAccess(submittedResult.count, Boolean(submittedResult.error));
  for (const [resource, problem] of [
    ["questions", settingsResult.error ?? !questions],
    ["question_lock", submittedResult.error ?? questionState === "unknown"],
    ["analytics", analyticsResult.error ?? !analytics],
    ["role_assignments", grants.error],
    ["delivery_summary", deliveryResult.error ?? !delivery],
  ] as const) if (problem) reportWorkspaceReadError(problem, cycleId, resource);
  const checks = cycleChecks({
    cycle, now: now.getTime(), questionCount: questions?.length ?? null, questionState,
    rounds: progress?.roundProgress ?? null, delivery, grants: grants.error ? null : grants.count,
  });
  const owner = hasPermission(user.memberships, cycleId, "MANAGE_MEMBERSHIPS");
  const blocked = progress?.roundProgress.filter((round) => !["FROZEN", "FINALIZED"].includes(round.status)) ?? [];

  return (
    <main className="workspace-stack cycle-setup mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`} title="Cycle settings"
        action={<WorkspaceRefresh />} />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/settings" />
      {closed && <RecruitmentAnalyticsPanel analytics={analytics} />}
      <div className="cycle-settings-grid" key={cycleId}>
        <aside className="cycle-checks" aria-labelledby="cycle-checks-title">
          <h2 id="cycle-checks-title">Cycle checks</h2>
          <p>Checked <time dateTime={now.toISOString()}>{formatEasternDateTime(now)}</time></p>
          <ul>{checks.map((check) => <li key={check.href}>
            <Link href={withWorkspaceCycle(check.href, cycleId)} data-state={check.state}>
              <strong>{check.label} <span aria-hidden="true">{check.href.startsWith("#") ? "↓" : "→"}</span></strong>
              <span>{check.detail}</span>
            </Link>
          </li>)}</ul>
          {owner && <Link className="cycle-operations-link" href={withWorkspaceCycle("/admin/operations", cycleId)}>Check system configuration →</Link>}
        </aside>
        <div className="cycle-editors">
          {setup && questions ? <CycleControls key={setup.phaseRevision} cycleId={cycleId} cycleStatus={cycle.status}
            revision={setup.phaseRevision} blockedRounds={blocked.map((r) => r.name)}
            openingSummary={`Saved dates in Detroit time · ${cycle.opens_at ? formatEasternDateTime(cycle.opens_at) : "No start date"} to ${cycle.closes_at ? formatEasternDateTime(cycle.closes_at) : "No deadline"}. ${questions.length} written ${questions.length === 1 ? "prompt" : "prompts"}.`} />
            : <section role="alert" className="workspace-panel"><h2>Cycle status</h2>
              <p>Couldn’t verify the saved settings. Refresh before changing the phase or dates.</p></section>}
          <div id="application-window">
            {setup && <CycleWindowForm cycleId={cycleId} revision={setup.windowRevision} cycleStatus={cycle.status} opensAt={setup.opensAt} closesAt={setup.closesAt} />}
          </div>
          <div id="application-questions">
            {setup && questions && questionState !== "unknown" ? (
              <QuestionEditor cycleId={cycleId} revision={setup.questionsRevision} initial={questions} locked={questionState === "frozen"} />
            ) : (
              <section className="workspace-panel" role="alert">
                <h2>Application questions</h2>
                <p>{!questions ? "Couldn’t load the prompts." : "Couldn’t verify whether submissions have started."} Refresh to check before editing.</p>
              </section>
            )}
          </div>
          <StandingThresholdsForm cycleId={cycleId} thresholds={standingThresholds} />
          {!closed && <RecruitmentAnalyticsPanel analytics={analytics} />}
          {owner && <details className="cycle-copy">
            <summary>Set up the next cycle</summary>
            <CloneCycleForm cycleId={cycleId} cycleName={cycle.name} />
          </details>}
        </div>
      </div>
    </main>
  );
}
