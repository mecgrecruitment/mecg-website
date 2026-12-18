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
import PipelineBoard from "./pipeline-board";
import NeedsYou from "./needs-you";
import { loadMemberWork } from "@/lib/member-work";
import { loadBoardNeeds } from "@/lib/admin-needs-server";
import RushEvaluationQueue from "./rush-evaluation-queue";
import { DECIDED_PIPELINE_STATUSES, PIPELINE_STATUSES } from "@/lib/workflow";
import { formatEasternDateTime } from "@/lib/date-time";
import { applicationStatusLabel, cycleStatusLabel, hashStageLabel } from "@/lib/labels";
import { currentHashStage } from "@/lib/hash-tally";
import { BallotEnvelope } from "@/components/ballot-envelope";
import { loadEvaluationCounts, loadRecruitmentRoster, loadRecruitmentSummary } from "./recruitment-dashboard-data";
import { applicantCode } from "@/lib/applicant-code";
import CommandMenu from "@/components/workspace/command-menu";
import { loadCommandDestinations } from "@/components/workspace/command-access";

export const metadata: Metadata = { title: "Home" };

function eventDate(startsAt: string) {
  return formatEasternDateTime(startsAt);
}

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
  const canPanel = hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS");
  const canManageCycle = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  // Same definition as the dossier: a Hash-panel-only viewer reviews blind.
  const panelOnly = canPanel && !canManageCycle && !canOperate;
  const now = new Date();
  const eventsQuery = supabase.from("events").select("id,name,starts_at,checkins(count)").eq("cycle_id", cycleId).order("starts_at").order("id").then(({ data, error }) => {
    if (error) throw error;
    return data;
  });
  const membership = user.memberships.find((candidate) => candidate.active && candidate.cycleId === cycleId);
  const isBoard = user.memberships.some((candidate) => candidate.active && candidate.cycleId === cycleId && ["BOARD", "OWNER"].includes(candidate.role));
  const [cycleResult, rosterRows, events, summary, memberWork, evaluationCounts, commandDestinations] = await Promise.all([
    supabase.from("rush_cycles").select("id,name,status,hash_stage").eq("id", cycleId).single(),
    loadRecruitmentRoster(supabase, cycleId, canOperate),
    eventsQuery,
    loadRecruitmentSummary(supabase, cycleId, now, async () =>
      (await eventsQuery).find((event) => Date.parse(event.starts_at) >= now.getTime())?.id ?? null),
    // The same task list /member shows. A failure there must not take the Board's home down.
    membership ? loadMemberWork({ supabase, user, membership, full: false }).catch((error) => { console.error("member work unavailable", error); return null; }) : null,
    // Scores are Hash-panel material, so counts are only read for viewers the dossier lets see them.
    canPanel ? loadEvaluationCounts(supabase, cycleId) : null,
    loadCommandDestinations(user, cycleId),
  ]);
  const boardNeeds = await loadBoardNeeds({
    supabase, cycleId, isBoard, canOperate,
    canManageMemberships: hasPermission(user.memberships, cycleId, "MANAGE_MEMBERSHIPS"),
    rounds: summary.roundProgress,
  });
  // Blind review: the roster carries applicant codes instead of names and no contact,
  // resume or access details, exactly as the dossier withholds them from panel-only viewers.
  const applications = rosterRows.map((application) => panelOnly
    // hasResume stays true on purpose: it must not raise "missing resume" queues for a viewer who cannot see resumes.
    ? { ...application, name: applicantCode(application.id), contact: "", hasResume: true, hasHeadshot: false, hasAccessibilityRequest: false }
    : application);
  if (cycleResult.error) throw cycleResult.error;
  const cycle = cycleResult.data;
  if (!cycle) redirect("/member");
  const canManage = canManageCycle;
  const hashStage = canManage || hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS")
    ? currentHashStage(cycle) : null;
  const { roundProgress, nextEventId, nextEventCapacity, nextEventRsvps, referralCount } = summary;
  const stageCounts = new Map<string, number>();
  let missingResumeCount = 0;
  let decidedCount = 0;
  for (const application of applications) {
    stageCounts.set(application.status, (stageCounts.get(application.status) ?? 0) + 1);
    if (!application.hasResume) missingResumeCount++;
    if (DECIDED_PIPELINE_STATUSES.has(application.status)) decidedCount++;
  }
  const submittedCount = stageCounts.get("SUBMITTED") ?? 0;
  const finalReviewCount = stageCounts.get("FINAL_REVIEW") ?? 0;
  const activeRounds = roundProgress.filter((round) => ["PUBLISHED", "ACTIVE"].includes(round.status));
  const upcomingEvents = events.filter((event) => Date.parse(event.starts_at) >= now.getTime());
  const pastEvents = events.filter((event) => Date.parse(event.starts_at) < now.getTime());

  const stages = [
    ...PIPELINE_STATUSES.filter((status) => !DECIDED_PIPELINE_STATUSES.has(status)).map((status) => ({
      key: status,
      label: applicationStatusLabel(status),
      count: stageCounts.get(status) ?? 0,
      href: `/admin?filter=${status}#applicants`,
    })),
    { key: "DECIDED", label: "Decided", count: decidedCount, href: "/admin?view=PIPELINE&decided=1#applicants" },
  ];

  const attentionItems = [
    missingResumeCount > 0
      ? { count: missingResumeCount, label: missingResumeCount === 1 ? "missing resume" : "missing resumes", detail: "Follow up before review", filter: "MISSING_RESUME" }
      : null,
    submittedCount > 0
      ? { count: submittedCount, label: submittedCount === 1 ? "new submission" : "new submissions", detail: "Waiting for eligibility review", filter: "SUBMITTED" }
      : null,
    finalReviewCount > 0
      ? { count: finalReviewCount, label: "in final review", detail: "Review evidence before a decision", filter: "FINAL_REVIEW" }
      : null,
  ].filter((item): item is { count: number; label: string; detail: string; filter: string } => Boolean(item));

  return (
    <main className="workspace-stack recruitment-dashboard mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`}
        title="Home"
        action={(
          <>
            {/* Moves into the shell header when the shell rewrite mounts one CommandMenu for every page. */}
            <CommandMenu
              destinations={commandDestinations}
              applicants={applications.map((application) => ({
                id: application.id,
                label: application.name,
                contact: application.contact,
                hint: applicationStatusLabel(application.status),
              }))}
              applicantHref={`/admin/applications/{id}?${new URLSearchParams({ returnTo: withWorkspaceCycle("/admin", cycleId), cycleId })}`}
              blind={panelOnly}
            />
            {canOperate && <Link href={withWorkspaceCycle("/admin/events/new", cycleId)} className="button-secondary">Schedule event</Link>}
          </>
        )}
      />
      <NeedsYou cycleId={cycleId} tasks={[...(memberWork?.tasks ?? []), ...(memberWork?.availableWork ?? [])]} board={boardNeeds} />
      {hashStage && (
        <section className="recruitment-room" aria-label="Active Hash session">
          <div className="recruitment-room-art" aria-hidden="true"><BallotEnvelope phase="waiting" /></div>
          <div className="recruitment-room-copy">
            <h2>{hashStageLabel(hashStage)} Hash is in session</h2>
            <p>The facilitator opens each ballot after review.</p>
          </div>
          <Link href={withWorkspaceCycle("/admin/hash/deliberate", cycleId)} className="recruitment-room-link">
            Review in Hash room <span aria-hidden="true">→</span>
          </Link>
        </section>
      )}
      <section className="recruitment-overview" aria-labelledby="recruitment-overview-title">
        <div className="recruitment-overview-heading">
          <h2 id="recruitment-overview-title">Applicants by stage</h2>
          <p>{activeRounds.length} active {activeRounds.length === 1 ? "round" : "rounds"}</p>
        </div>
        <nav className="recruitment-stages" aria-label={`${applications.length} applicants by stage`}>
          {stages.map((stage) => (
            <a
              data-roster-queue
              key={stage.key}
              href={withWorkspaceCycle(stage.href, cycleId)}
              className="recruitment-stage"
              data-attention={stage.key === "FINAL_REVIEW" && stage.count > 0 ? "" : undefined}
              data-empty={stage.count === 0 ? "" : undefined}
            >
              <strong>{stage.count}</strong>
              <span>{stage.label}</span>
            </a>
          ))}
        </nav>
      </section>
      <div className="recruitment-layout">
        <aside className="recruitment-rail recruitment-priorities" aria-label="Cycle priorities">
          <section>
            <div className="recruitment-priorities-heading">
              <h2>Needs your attention</h2>
              <a href="#applicants" className="recruitment-jump">Go to applicant roster <span aria-hidden="true">↓</span></a>
            </div>
            {attentionItems.length ? attentionItems.map((item) => (
              <a
                data-roster-queue
                key={item.filter}
                href={withWorkspaceCycle(`/admin?filter=${item.filter}#applicants`, cycleId)}
                className="recruitment-queue"
              >
                <span>{item.count}</span>
                <div><strong>{item.label}</strong><p>{item.detail}</p></div>
                <span aria-hidden="true">→</span>
              </a>
            )) : <p className="text-sm text-muted">No applicants need follow-up in these queues.</p>}
          </section>
        </aside>
        <div className="recruitment-main">
          <PipelineBoard
            applications={applications.map((application) => ({
              ...application,
              submittedLabel: submittedDate.format(new Date(application.submittedAt)),
              evaluations: evaluationCounts?.get(application.id) ?? (evaluationCounts ? { submitted: 0, total: 0 } : null),
            }))}
            blind={panelOnly}
            showEvaluations={canPanel && evaluationCounts !== null}
            canOperate={canOperate}
            canAdvance={canManage}
            cycleId={cycle.id}
            referralCount={referralCount}
          />
          {canOperate && <details className="recruitment-manual"><summary>Add an applicant manually</summary><p className="mb-4 text-sm text-muted">Use this when someone cannot submit the standard application.</p><AddApplicantForm cycleId={cycle.id} /></details>}
        </div>
        <aside className="recruitment-rail recruitment-follow-up" aria-label="Events and evaluations">
          <section>
            <h2>Upcoming events</h2>
            {upcomingEvents.length ? upcomingEvents.slice(0, 1).map(event => <article key={event.id} className="recruitment-event"><Link href={withWorkspaceCycle(`/admin/events/${event.id}`, cycleId)}>{event.name}</Link><p>{eventDate(event.starts_at)}</p><p>{event.checkins[0]?.count ?? 0} checked in{event.id === nextEventId && nextEventCapacity > 0 && <> · {nextEventRsvps}/{nextEventCapacity} RSVPs</>}</p></article>) : <p className="text-sm text-muted">No upcoming events scheduled.</p>}
            {upcomingEvents.length > 1 && <details className="mt-4"><summary className="min-h-11 cursor-pointer text-sm font-semibold">Later events · {upcomingEvents.length - 1}</summary>{upcomingEvents.slice(1).map(event => <article key={event.id} className="recruitment-event"><Link href={withWorkspaceCycle(`/admin/events/${event.id}`, cycleId)}>{event.name}</Link><p>{eventDate(event.starts_at)}</p></article>)}</details>}
            {pastEvents.length > 0 && <details className="mt-4"><summary className="min-h-11 cursor-pointer text-sm font-semibold">Past events · {pastEvents.length}</summary>{pastEvents.slice().reverse().map(event => <article key={event.id} className="recruitment-event"><Link href={withWorkspaceCycle(`/admin/events/${event.id}`, cycleId)}>{event.name}</Link><p>{eventDate(event.starts_at)} · {event.checkins[0]?.count ?? 0} checked in</p></article>)}</details>}
          </section>
          <RushEvaluationQueue rounds={roundProgress} cycleId={cycleId} canOperate={canOperate} />
        </aside>
      </div>
    </main>
  );
}
