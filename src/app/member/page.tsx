import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { selectWorkspaceMembership, requestedWorkspaceCycleId } from "@/lib/workspace-cycle";
import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import EvaluationForm from "./evaluation-form";
import ConflictForm from "./conflict-form";
import ProfileForm from "./profile-form";
import BuddySlotForm from "./buddy-slot-form";
import WorkQueue from "./work-queue";
import WorkspaceRefresh from "@/components/workspace-refresh";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import { reportWorkspaceReadError } from "@/lib/workspace-read";
import { assignmentStatusLabel, cycleStatusLabel, roundStatusLabel } from "@/lib/labels";
import { screeningRpc, type ScreeningQueueItem } from "@/lib/screening-rpc";
import { loadWorkspaceContext } from "@/lib/workspace-context";
import { formatEasternDateTime } from "@/lib/date-time";
import { loadCalibrationStates } from "./calibration/load";
import { GROUP_CASE_VISIBLE_STATUSES, groupCaseWorkspaceState } from "./group-case/workspace-state";
import { evaluationTaskHref, selectedEvaluationAssignment } from "./assignment-navigation";
import { canVoteInStage, currentHashStage } from "@/lib/hash-tally";
import { openBallotIds, pollHashLive } from "@/lib/hash-live";
import { parseScreeningProgress, screeningDeadlineLabel } from "./screening/screening-draft";
import type { SpeedDatingRoster } from "@/lib/speed-dating-roster";
import type { TallyItem } from "@/components/tally-strip";
import { orderedWorkTasks, roundWorkOpen, taskDeadline, type MemberWorkTask } from "./work-tasks";
import { gradTermBaseYear } from "@/lib/grad-term";

export const metadata: Metadata = { title: "My work" };

function formatDeadline(closesAt: string) {
  return formatEasternDateTime(closesAt);
}

function isSubmitted(assignment: { status: string; evaluations: Array<{ status: string }> }) {
  return ["SUBMITTED", "LOCKED"].includes(assignment.status)
    || assignment.evaluations.some((evaluation) => ["SUBMITTED", "LOCKED"].includes(evaluation.status));
}

export default async function MemberPage({ searchParams }: { searchParams: Promise<{ round?: string; assignment?: string }> }) {
  const [user, { round: roundFilter, assignment: requestedAssignmentId }] = await Promise.all([requireMember(), searchParams]);
  // Group Case grading moved to its own page; old links and bookmarks still land there.
  if (roundFilter === "GROUP_CASE") redirect(withWorkspaceCycle("/member/group-case", await requestedWorkspaceCycleId()));
  if (roundFilter === "SPEED_DATING") redirect(withWorkspaceCycle("/member/speed-dating", await requestedWorkspaceCycleId()));
  const cycleMembership = await selectWorkspaceMembership(user, ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"]);
  if (!cycleMembership) return null;
  const { cycleId } = cycleMembership;

  const [supabase, workspaceContext] = await Promise.all([createClient(), loadWorkspaceContext(cycleId)]);
  if (workspaceContext.error) throw new Error(workspaceContext.error.message);
  if (typeof workspaceContext.data?.isScreeningReviewer !== "boolean") throw new Error("Missing workspace context");
  const { isScreeningReviewer } = workspaceContext.data;
  const canGradeRoundWork = !isScreeningReviewer && user.memberships.some((membership) =>
    membership.active && membership.cycleId === cycleId && ["MEMBER", "BOARD", "PANEL", "OWNER"].includes(membership.role));
  const hashStage = currentHashStage(cycleMembership.cycle);
  const canVote = hashStage !== null && user.memberships.some((membership) =>
    membership.active && membership.cycleId === cycleId && canVoteInStage(membership.role, hashStage));

  // Read the role first. A blind reviewer never needs the named evaluation
  // roster or conflicts list. The two live grading rounds use dedicated RPCs.
  const [
    written, gradingEvents, calibrationStates, slots, profileResult,
    groupCase, cycleEvents, speed, applicants, screeningQueue, screeningContext, ballot, ownVotes,
  ] = await Promise.all([
    canGradeRoundWork ? supabase.from("evaluation_assignments")
      .select("id,status,updated_at,applications!inner(id,pnms!inner(name)),rounds!inner(id,kind,name,status,closes_at,rubrics!rubrics_round_id_fkey(id,version,minimum_observed_criteria,rubric_criteria(id,name,description,weight,required,position))),evaluations(status)")
      .eq("evaluator_id", user.id).eq("rounds.cycle_id", cycleId)
      .not("rounds.kind", "in", "(SPEED_DATING,GROUP_CASE)") : null,
    supabase.rpc("my_grading_events"),
    canGradeRoundWork ? loadCalibrationStates(supabase, cycleId) : [],
    supabase.from("buddy_slots").select("id,starts_at,ends_at")
      .eq("cycle_id", cycleId).eq("member_id", user.id).order("starts_at"),
    supabase.from("profiles").select("display_name,grad_term,major,position_title,bio").eq("id", user.id).maybeSingle(),
    canGradeRoundWork ? supabase.from("rounds").select("id,status,closes_at").eq("cycle_id", cycleId)
      .eq("kind", "GROUP_CASE").in("status", [...GROUP_CASE_VISIBLE_STATUSES])
      .order("created_at", { ascending: false }).limit(1).maybeSingle() : null,
    supabase.from("events").select("id").eq("cycle_id", cycleId),
    canGradeRoundWork ? supabase.from("rounds").select("id,kind,status,closes_at")
      .eq("cycle_id", cycleId).eq("kind", "SPEED_DATING").in("status", ["PUBLISHED", "ACTIVE"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle() : null,
    isScreeningReviewer ? null : supabase.rpc("member_applicants", { target_cycle_id: cycleId }),
    isScreeningReviewer ? screeningRpc<ScreeningQueueItem[]>(supabase, "my_screening_queue", { target_cycle_id: cycleId }) : null,
    isScreeningReviewer ? screeningRpc<unknown>(supabase, "screening_reviewer_context", { target_cycle_id: cycleId }) : null,
    canVote ? pollHashLive(supabase, cycleId) : null,
    canVote ? supabase.from("hash_votes").select("application_id")
      .eq("cycle_id", cycleId).eq("voter_id", user.id).eq("stage", hashStage) : null,
  ]);
  if (written?.error) throw written.error;
  if (screeningQueue?.error) throw new Error(screeningQueue.error.message);
  if (screeningContext?.error) throw new Error(screeningContext.error.message);
  const missingSources: string[] = [];
  for (const [label, error] of [
    ["Event observations", gradingEvents.error ?? cycleEvents.error],
    ["Group Case", groupCase?.error],
    ["Speed Dating", speed?.error],
  ] as const) {
    if (error) {
      reportWorkspaceReadError(error, cycleId, label);
      missingSources.push(label);
    }
  }
  if (slots.error) reportWorkspaceReadError(slots.error, cycleId, "availability");
  if (profileResult.error) reportWorkspaceReadError(profileResult.error, cycleId, "profile");
  if (applicants?.error) reportWorkspaceReadError(applicants.error, cycleId, "conflicts");
  if (ownVotes?.error) reportWorkspaceReadError(ownVotes.error, cycleId, "ballot");
  const profile = profileResult.data;
  const screeningProgress = parseScreeningProgress(screeningContext?.data);
  const groupCaseRound = groupCase?.data;
  const speedDating = speed?.data?.kind === "SPEED_DATING" ? speed.data : null;
  const checkedAt = new Date().getTime();
  const speedDatingOpen = speedDating && roundWorkOpen(speedDating, checkedAt);
  const speedRoster = speedDatingOpen
    ? await screeningRpc<SpeedDatingRoster>(supabase, "my_speed_dating_roster", { target_round_id: speedDating.id })
    : null;
  if (speedRoster?.error) reportWorkspaceReadError(speedRoster.error, cycleId, "ratings");
  // My work only needs completion for open ballots. Never fetch a vote's
  // direction or turn a sealed applicant into a task the member cannot finish.
  const liveBallot = !ownVotes?.error && ballot?.live?.stage === hashStage ? ballot.live : null;
  const voted = new Set(ownVotes?.data?.map((row) => row.application_id));
  const ballotProgress: TallyItem[] = [...openBallotIds(liveBallot, hashStage)]
    .map((id) => ({ id, state: voted.has(id) ? "done" : "empty" }));
  const ballotVoted = ballotProgress.filter((item) => item.state === "done").length;
  // The roster only feeds the progress strip; if it fails, the task shows without counts.
  const speedApplicants = speedRoster?.error ? [] : speedRoster?.data?.applicants ?? [];
  const speedProgress: TallyItem[] = speedApplicants.map((applicant) => ({ id: applicant.applicationId, state: applicant.score === null ? "empty" : "done" }));
  const speedRated = speedProgress.filter((item) => item.state === "done").length;
  // Speed Dating assignments are created in groups and must only be submitted
  // through the atomic group workspace. Never expose a member to this legacy
  // one-applicant evaluation form.
  // Inline Group Case observations use SUBMITTED as a persistence state, not
  // immutable completion. Their own workspace owns quality and editability.
  const assignmentRows = (written?.data ?? []).filter((assignment) => !["SPEED_DATING", "GROUP_CASE"].includes(assignment.rounds.kind));
  const groupCaseState = groupCaseRound ? groupCaseWorkspaceState(groupCaseRound) : null;
  const isReady = (assignment: (typeof assignmentRows)[number]) => !isSubmitted(assignment)
    && ["ASSIGNED", "IN_PROGRESS"].includes(assignment.status)
    && roundWorkOpen(assignment.rounds, checkedAt);
  const openAssignments = assignmentRows.filter(isReady);
  const acknowledgedRubrics = new Set(calibrationStates.filter((state) => state.acknowledgedAt).map((state) => state.rubricId));
  const visible = assignmentRows
    .sort((a, b) => {
      const rank = (assignment: typeof a) => isReady(assignment) ? 0 : isSubmitted(assignment) ? 2 : ["RECUSED", "MISSED"].includes(assignment.status) ? 3 : 1;
      const stateOrder = rank(a) - rank(b);
      if (stateOrder) return stateOrder;
      const deadlineA = a.rounds.closes_at ? new Date(a.rounds.closes_at).getTime() : Number.POSITIVE_INFINITY;
      const deadlineB = b.rounds.closes_at ? new Date(b.rounds.closes_at).getTime() : Number.POSITIVE_INFINITY;
      return deadlineA - deadlineB || a.applications.pnms.name.localeCompare(b.applications.pnms.name);
    });
  const roundTotals = new Map<string, number>();
  const positions = new Map<string, number>();
  const eligibleAssignmentIds = visible.flatMap((assignment) => {
    if (!isReady(assignment)) return [];
    const position = (roundTotals.get(assignment.rounds.id) ?? 0) + 1;
    roundTotals.set(assignment.rounds.id, position);
    positions.set(assignment.id, position);
    const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
    return rubric && acknowledgedRubrics.has(rubric.id) ? [assignment.id] : [];
  });
  const selectedAssignmentId = selectedEvaluationAssignment(eligibleAssignmentIds, requestedAssignmentId);
  const cycleEventIds = new Set((cycleEvents.data ?? []).map((event) => event.id));
  const selectedCycleGradingEvents = (gradingEvents.data ?? []).filter((event) => cycleEventIds.has(event.event_id));
  const currentWorkspace = withWorkspaceCycle("/member", cycleId);
  const calibrationTasks = Array.from(new Map(openAssignments.flatMap((assignment) => {
    const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
    return rubric && !acknowledgedRubrics.has(rubric.id)
      ? [[assignment.rounds.id, {
        href: `/member/calibration/${assignment.rounds.id}?return=${encodeURIComponent(currentWorkspace)}`,
        label: `Calibrate for ${assignment.rounds.name}`,
        detail: `Review rubric version ${rubric.version} before evaluating applicants`,
        dueAt: assignment.rounds.closes_at ? taskDeadline(assignment.rounds.closes_at) : Number.POSITIVE_INFINITY,
      }] as const]
      : [];
  })).values());
  // One list of what this member actually owes, ordered by deadline. Before
  // this, learning whether you were behind meant visiting /member,
  // /member/screening and /member/event and comparing three separate views.
  const tasks = orderedWorkTasks([
    ...calibrationTasks,
    ...openAssignments.filter((assignment) => assignment.rounds.kind !== "GROUP_CASE").flatMap((assignment) => {
      const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
      if (!rubric || !acknowledgedRubrics.has(rubric.id)) return [];
      return [{
        href: evaluationTaskHref(assignment.id),
        label: `Evaluate ${assignment.applications.pnms.name}`,
        detail: assignment.rounds.name,
        dueAt: taskDeadline(assignment.rounds.closes_at),
      }];
    }),
    ...(screeningQueue?.data ?? [])
      .filter((item) => item.assignment_status === "ASSIGNED")
      .map((item) => ({
        href: `/member/screening/${item.assignment_id}`,
        label: `Screen candidate ${item.candidate_code}`,
        detail: screeningProgress && !Number.isFinite(taskDeadline(screeningProgress.deadline)) ? screeningDeadlineLabel(screeningProgress.deadline) : "First read",
        dueAt: taskDeadline(screeningProgress?.deadline),
      })),
    ...selectedCycleGradingEvents.filter((event) => event.grading_open).map((event) => ({
      href: `/member/event?event=${encodeURIComponent(event.event_id)}`,
      label: `Add observations from ${event.event_name}`,
      detail: "Qualitative observations are open now",
      dueAt: Number.POSITIVE_INFINITY,
    })),
    ...(speedDatingOpen && canGradeRoundWork
      ? [{
          href: "/member/speed-dating",
          label: "Grade Speed Dating",
          detail: [
            speedRoster?.error ? "Ratings unavailable" : speedProgress.length ? `${speedRated} of ${speedProgress.length} rated` : null,
            "Each rating saves separately.",
          ].filter(Boolean).join(" · "),
          dueAt: taskDeadline(speedDating.closes_at),
          progress: speedProgress.length ? speedProgress : undefined,
        }]
      : []),
    ...(groupCaseState?.kind === "active" && canGradeRoundWork
      ? [{
          href: withWorkspaceCycle("/member/group-case", cycleId),
          label: "Continue Group Case observations",
          detail: groupCaseState.detail,
          dueAt: taskDeadline(groupCaseRound?.closes_at),
        }]
      : []),
  ]);
  // Eligibility does not reveal whether the member has finished their ballot.
  // Keep voting discoverable without counting it as an unfinished assignment.
  const availableWork: MemberWorkTask[] = canVote
    ? [{
        href: "/member/hash",
        label: ballotProgress.length ? "Review your Hash ballot" : "Join Hash",
        detail: ownVotes?.error ? "Couldn’t check saved votes. Open Hash to check your ballot." : !ballotProgress.length
          ? liveBallot ? "Your ballot will appear when the facilitator opens voting." : "Open Hash to check the current ballot."
          : ballotVoted === ballotProgress.length
            ? `Ballot complete · ${ballotVoted} of ${ballotVoted} voted. You can change each vote until the facilitator seals it.`
            : `Voted ${ballotVoted} of ${ballotProgress.length}. Each vote saves privately.`,
        dueAt: Number.POSITIVE_INFINITY,
        action: ballotProgress.length ? "Open ballot" : undefined,
        progress: ballotProgress.length ? ballotProgress : undefined,
      }]
    : [];
  const preparation: MemberWorkTask[] = speedDating?.status === "PUBLISHED" && canGradeRoundWork
    ? [{ href: "/member/speed-dating", label: "Prepare for Speed Dating", detail: "The round is published. Ratings open when the Board starts it.", dueAt: Number.POSITIVE_INFINITY }]
    : [];
  const completed = assignmentRows
    .filter(isSubmitted)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  const unfinishedAssignments = visible.filter((assignment) => !isSubmitted(assignment));
  const submittedRow = (assignment: (typeof completed)[number]) => (
    <li key={assignment.id}>
      <div><strong>{assignment.applications.pnms.name}</strong><p>{assignment.rounds.name}</p></div>
      <span>Submitted</span>
    </li>
  );

  return (
    <main className="workspace-private workspace-stack member-home mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow={`${cycleMembership.cycle.name} · ${cycleStatusLabel(cycleMembership.cycle.status)}`}
        title="My work"
        action={<WorkspaceRefresh />}
      />
      <WorkspaceNav user={user} cycleId={cycleId} current={currentWorkspace} />
      <div className="member-work-layout">
        <div className="member-work-primary">
          <WorkQueue tasks={tasks} ballot={availableWork[0]} missingSources={missingSources}
            cycleId={cycleId} screening={isScreeningReviewer ? screeningProgress : null} />
          {preparation.length > 0 && <section className="member-panel member-reference" aria-labelledby="member-prepare">
            <h2 id="member-prepare">Prepare</h2>
            {preparation.map((task) => <div key={task.href}>
              <p>{task.detail}</p>
              <Link href={withWorkspaceCycle(task.href, cycleId)}>{task.label} <span aria-hidden="true">→</span></Link>
            </div>)}
          </section>}
          {groupCaseState && groupCaseState.kind !== "active" && canGradeRoundWork && <section className="member-panel member-reference">
            <h2>Group Case · {groupCaseState.label}</h2>
            <p>{groupCaseState.detail}</p>
            <Link href={withWorkspaceCycle("/member/group-case", cycleId)}>{groupCaseState.action} <span aria-hidden="true">→</span></Link>
          </section>}
          {unfinishedAssignments.length > 0 && <section className="member-assigned" aria-labelledby="assigned-evaluations">
            <div className="member-section-heading">
              <h2 id="assigned-evaluations">Assigned evaluations</h2>
              <span>{unfinishedAssignments.length} records</span>
            </div>
            <div className="member-assigned-list">
              {unfinishedAssignments.map((assignment) => {
                const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
                const ready = isReady(assignment);
                const calibrated = Boolean(rubric && acknowledgedRubrics.has(rubric.id));
                const selected = assignment.id === selectedAssignmentId;
                const criteria = [...(rubric?.rubric_criteria ?? [])].sort((a, b) => a.position - b.position);
                const roundPosition = positions.get(assignment.id);
                const statusLabel = ready
                    ? "Ready now"
                    : ["RECUSED", "MISSED"].includes(assignment.status)
                      ? assignmentStatusLabel(assignment.status)
                      : roundStatusLabel(assignment.rounds.status);
                return (
                  <article
                    id={`assignment-${assignment.id}`}
                    key={assignment.id}
                    tabIndex={selected ? -1 : undefined}
                    aria-labelledby={`assignment-heading-${assignment.id}`}
                    className="member-panel member-evaluation scroll-mt-24"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-mecg-orange-ink">{assignment.rounds.name}</p>
                        <h3 id={`assignment-heading-${assignment.id}`} className="mt-2 text-lg font-semibold text-mecg-navy">{assignment.applications.pnms.name}</h3>
                      </div>
                      <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${ready ? "bg-mecg-orange/15 text-mecg-orange-ink" : "bg-wash text-muted"}`}>
                        {statusLabel}
                      </span>
                    </div>
                    {assignment.rounds.closes_at && <p className="mt-2 text-xs text-muted">Closes {formatDeadline(assignment.rounds.closes_at)}</p>}
                    {ready && roundPosition !== undefined && (
                      <p className="mt-2 text-xs font-semibold text-muted">Applicant {roundPosition} of {roundTotals.get(assignment.rounds.id)} in this round</p>
                    )}
                    {ready && rubric && calibrated && selected ? (
                      <details className="mt-3" open={selected}>
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl bg-wash px-4 py-3 font-semibold text-mecg-navy inset-ring inset-ring-line marker:content-none">
                          <span>Continue evaluation</span>
                          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="disclosure-chevron shrink-0 text-mecg-blue" aria-hidden="true">
                            <path d="M5 8l5 5 5-5" />
                          </svg>
                        </summary>
                        <div className="disclosure-panel">
                          <EvaluationForm key={assignment.id} assignmentId={assignment.id} criteria={criteria} minimumObservedCriteria={rubric.minimum_observed_criteria} />
                          <p className="mt-3 text-xs leading-5 text-muted">Saving keeps your draft. Lock the evaluation when you’re done to move to the next applicant.</p>
                        </div>
                      </details>
                    ) : ready && rubric && calibrated ? (
                      <Link
                        href={withWorkspaceCycle(evaluationTaskHref(assignment.id), cycleId)}
                        className="button-secondary mt-3 inline-flex min-h-11 items-center justify-center text-sm"
                      >
                        Grade this applicant
                      </Link>
                    ) : ready && rubric ? (
                      <div className="mt-3 rounded-xl bg-mecg-orange/15 p-4">
                        <p className="text-sm font-semibold text-mecg-navy">Calibration required before evaluation</p>
                        <p className="mt-1 text-xs leading-5 text-muted">Review the active rubric anchors once for this round. Calibration is advisory and never adjusts your score.</p>
                        <Link href={withWorkspaceCycle(`/member/calibration/${assignment.rounds.id}?return=${encodeURIComponent(currentWorkspace)}`, cycleId)} className="button-primary mt-3 inline-flex text-sm">Review calibration</Link>
                      </div>
                    ) : ready ? (
                      <p className="mt-3 text-sm text-muted">This round is active, but its scoring guide is unavailable. Contact the Board before evaluating.</p>
                    ) : assignment.status === "RECUSED" ? (
                      <p className="mt-3 text-sm text-muted">You are recused from this applicant. No evaluation is required.</p>
                    ) : assignment.status === "MISSED" ? (
                      <p className="mt-3 text-sm text-muted">This assignment is closed and marked missed.</p>
                    ) : assignment.rounds.status === "ACTIVE" && !roundWorkOpen(assignment.rounds, checkedAt) ? (
                      <p className="mt-3 text-sm text-muted">The grading deadline has passed or is unavailable. This evaluation cannot be edited.</p>
                    ) : (
                      <p className="mt-3 text-sm text-muted">This form opens when the Board activates the round.</p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>}
        </div>
        <aside className="member-work-secondary" aria-label="Activity and account">
          {!isScreeningReviewer && <section className="member-panel member-history">
            <div className="member-section-heading">
              <h2>Submitted and locked</h2>
              <span>{completed.length}</span>
            </div>
            {completed.length ? <>
              <p>Your evaluation is locked. Contact the Board if you find an error.</p>
              <ul>{completed.slice(0, 6).map(submittedRow)}</ul>
              {completed.length > 6 && <details><summary>Show {completed.length - 6} earlier submissions</summary>
                <ul>{completed.slice(6).map(submittedRow)}</ul>
              </details>}
            </> : <p>Your submitted written evaluations will appear here.</p>}
          </section>}
          <section className="member-panel member-settings">
            <h2>Member tools</h2>
            {!isScreeningReviewer && (
              <details>
                <summary>Report a conflict</summary>
                {applicants?.error ? <p role="status" className="member-read-error">Couldn’t load applicants. Refresh before reporting a conflict.</p> :
                  <ConflictForm key={cycleId} applications={(applicants?.data ?? []).map(({ id, name }) => ({ id, name }))} />}
              </details>
            )}
            <details>
              <summary>Buddy availability</summary>
              {slots.error ? <p role="status" className="member-read-error">Couldn’t load existing times. Refresh before adding a meeting.</p> :
                <BuddySlotForm key={cycleId} cycleId={cycleId} slots={slots.data.map((slot) => ({ id: slot.id, startsAt: slot.starts_at, endsAt: slot.ends_at }))} />}
            </details>
            <details>
              <summary>Edit my profile</summary>
              {profileResult.error ? <p role="status" className="member-read-error">Couldn’t load your profile. Refresh before making changes.</p> :
                <ProfileForm initial={{
                  displayName: profile?.display_name ?? user.name,
                  gradTerm: profile?.grad_term ?? "",
                  major: profile?.major ?? "",
                  position: profile?.position_title ?? "",
                  bio: profile?.bio ?? "",
                }} gradBaseYear={gradTermBaseYear(new Date())} />}
            </details>
          </section>
        <figure className="member-community">
          <div className="member-community-image"><Image src="/mecg/chapter-presentation-2026.jpeg" alt="MECG members together at a club presentation" fill sizes="(min-width: 1024px) 320px, 360px" /></div>
          <figcaption>MECG members at a club presentation.</figcaption>
          <Link href="/team">Meet the club <span className="ml-2" aria-hidden="true">→</span></Link>
        </figure>
      </aside>
      </div>
    </main>
  );
}
