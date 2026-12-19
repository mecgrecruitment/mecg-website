import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { CurrentUser } from "@/lib/auth";
import { formatEasternDateTime } from "@/lib/date-time";
import { canVoteInStage, currentHashStage } from "@/lib/hash-tally";
import { openBallotIds, pollHashLive } from "@/lib/hash-live";
import { screeningRpc, type ScreeningQueueItem } from "@/lib/screening-rpc";
import { loadWorkspaceContext } from "@/lib/workspace-context";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { isSpeedDatingRoster, speedDatingRatingsConfirmed, type SpeedDatingRoster } from "@/lib/speed-dating-roster";
import { groupCaseReviewsQualified, isGroupCaseRoster } from "@/lib/group-case-roster";
import type { TallyItem } from "@/components/tally-strip";
import { loadCalibrationStates } from "@/app/member/calibration/load";
import { GROUP_CASE_VISIBLE_STATUSES, groupCaseWorkspaceState } from "@/app/member/group-case/workspace-state";
import { evaluationTaskHref, selectedEvaluationAssignment } from "@/app/member/assignment-navigation";
import { parseScreeningProgress, screeningDeadlineLabel } from "@/app/member/screening/screening-draft";
import { orderedWorkTasks, reviewTaskHref, roundWorkOpen, taskDeadline, type MemberWorkTask } from "@/app/member/work-tasks";

// The member's own work: what is assigned, what is open and what is still to
// prepare. /member renders all of it and /admin shows the same "Needs you" list
// at the top, so the derivation lives here once.
export function formatDeadline(closesAt: string) {
  return formatEasternDateTime(closesAt);
}

type AssignmentProgress = { status: string; evaluations: Array<{ status: string | null }> };

export function isSubmitted(assignment: AssignmentProgress) {
  return ["SUBMITTED", "LOCKED"].includes(assignment.status)
    || assignment.evaluations.some((evaluation) => evaluation.status === "SUBMITTED" || evaluation.status === "LOCKED");
}

export function isReady(assignment: AssignmentProgress & { rounds: { status: string; closes_at: string | null } }) {
  return !isSubmitted(assignment)
    && ["ASSIGNED", "IN_PROGRESS"].includes(assignment.status)
    && roundWorkOpen(assignment.rounds);
}


const EMPTY_ROWS = Promise.resolve({ data: null, error: null });
const EMPTY_ROW = Promise.resolve({ data: null, error: null });

type Client = Awaited<ReturnType<typeof createClient>>;

export async function loadMemberWork({ supabase, user, membership, roundFilter = null, requestedAssignmentId, full = true }: {
  supabase: Client;
  user: CurrentUser;
  membership: CurrentUser["memberships"][number];
  roundFilter?: string | null;
  requestedAssignmentId?: string;
  // The /member page also needs the conflict list, buddy slots and profile; the
  // Board home only needs the task list.
  full?: boolean;
}) {
  const cycleId = membership.cycleId;
  const [{ data: assignments, error }, workspaceContext, { data: gradingEvents }, calibrationStates, { data: buddySlots, error: buddySlotsError }, { data: profile }, { data: groupCaseRound, error: groupCaseRoundError }, { data: cycleEvents, error: cycleEventsError }, { data: speedDatingRound, error: speedDatingRoundError }] = await Promise.all([
    supabase.from("evaluation_assignments").select("id, status, updated_at, applications!inner(id, pnms!inner(name)), rounds!inner(id, kind, name, status, closes_at, rubrics!rubrics_round_id_fkey(id, version, minimum_observed_criteria, rubric_criteria(id, name, description, weight, required, position))), evaluations(status)").eq("evaluator_id", user.id).eq("rounds.cycle_id", cycleId),
    loadWorkspaceContext(cycleId),
    supabase.rpc("my_grading_events"),
    loadCalibrationStates(supabase, cycleId),
    full ? supabase.from("buddy_slots").select("id, starts_at, ends_at").eq("cycle_id", cycleId).eq("member_id", user.id).order("starts_at") : EMPTY_ROWS,
    full ? supabase.from("profiles").select("display_name,grad_term,major,position_title,bio").eq("id", user.id).maybeSingle() : EMPTY_ROW,
    supabase.from("rounds").select("id, status, closes_at").eq("cycle_id", cycleId).eq("kind", "GROUP_CASE").in("status", [...GROUP_CASE_VISIBLE_STATUSES]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("events").select("id").eq("cycle_id", cycleId),
    supabase.from("rounds").select("id, kind, status, closes_at").eq("cycle_id", cycleId).eq("kind", "SPEED_DATING").in("status", ["PUBLISHED", "ACTIVE"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) throw error;
  if (groupCaseRoundError) throw groupCaseRoundError;
  if (speedDatingRoundError) throw speedDatingRoundError;
  if (cycleEventsError) throw cycleEventsError;
  if (buddySlotsError) throw buddySlotsError;
  if (workspaceContext.error) throw new Error(workspaceContext.error.message);
  const isScreeningReviewer = workspaceContext.data?.isScreeningReviewer ?? false;
  const canGradeRoundWork = !isScreeningReviewer && user.memberships.some((membership) => membership.active && membership.cycleId === cycleId && ["MEMBER", "BOARD", "PANEL", "OWNER"].includes(membership.role));
  const { data: applications, error: applicantsError } = isScreeningReviewer || !full
    ? { data: [], error: null }
    : await supabase.rpc("member_applicants", { target_cycle_id: cycleId });
  const screeningQueue = isScreeningReviewer
    ? await screeningRpc<ScreeningQueueItem[]>(supabase, "my_screening_queue", { target_cycle_id: cycleId })
    : { data: [], error: null };
  if (applicantsError) throw applicantsError;
  if (screeningQueue.error) throw new Error(screeningQueue.error.message);
  const screeningContext = isScreeningReviewer
    ? await screeningRpc<unknown>(supabase, "screening_reviewer_context", { target_cycle_id: cycleId })
    : { data: null, error: null };
  if (screeningContext.error) throw new Error(screeningContext.error.message);
  const screeningProgress = parseScreeningProgress(screeningContext.data);
  const hashStage = currentHashStage(membership.cycle);
  const canVote = hashStage !== null && user.memberships.some((membership) => membership.active && membership.cycleId === cycleId && canVoteInStage(membership.role, hashStage));
  const speedDating = speedDatingRound?.kind === "SPEED_DATING" ? speedDatingRound : null;
  const speedDatingOpen = speedDating && roundWorkOpen(speedDating);
  const groupCaseState = groupCaseRound ? groupCaseWorkspaceState(groupCaseRound) : null;
  const activeRoundFilter = roundFilter === "SPEED_DATING" ? ("SPEED_DATING" as const) : null;
  const [ballot, ownVotes, speedRoster, groupRoster] = await Promise.all([
    canVote ? pollHashLive(supabase, cycleId) : null,
    canVote ? supabase.from("hash_votes").select("application_id").eq("cycle_id", cycleId).eq("voter_id", user.id).eq("stage", hashStage) : null,
    speedDatingOpen && canGradeRoundWork ? screeningRpc<unknown>(supabase, "my_speed_dating_roster", { target_round_id: speedDating.id }) : null,
    groupCaseRound && groupCaseState?.kind === "active" && canGradeRoundWork
      ? screeningRpc<unknown>(supabase, "group_case_roster_v2", { target_round_id: groupCaseRound.id }) : null,
  ]);
  if (ownVotes?.error) throw ownVotes.error;
  // My work only needs completion for open ballots. Never fetch a vote's
  // direction or turn a sealed applicant into a task the member cannot finish.
  const liveBallot = ballot?.live?.stage === hashStage ? ballot.live : null;
  const voted = new Set(ownVotes?.data?.map((row) => row.application_id));
  const ballotProgress: TallyItem[] = [...openBallotIds(liveBallot, hashStage)]
    .map((id) => ({ id, state: voted.has(id) ? "done" : "empty" }));
  const ballotVoted = ballotProgress.filter((item) => item.state === "done").length;
  // An unavailable roster cannot prove the grader has completed the round.
  const speedDatingRoster: SpeedDatingRoster | null = isSpeedDatingRoster(speedRoster?.data) && !speedRoster?.error ? speedRoster.data : null;
  const speedApplicants = speedDatingRoster?.applicants ?? [];
  const speedDatingComplete = speedDatingRatingsConfirmed(speedApplicants);
  const groupCaseRoster = isGroupCaseRoster(groupRoster?.data) && !groupRoster?.error ? groupRoster.data : null;
  const groupCaseComplete = groupCaseReviewsQualified(groupCaseRoster?.groups.flatMap((group) => group.applicants) ?? []);
  const speedProgress: TallyItem[] = speedApplicants.map((applicant) => ({ id: applicant.applicationId, state: applicant.score === null || !applicant.savedAt ? "empty" : "done" }));
  const speedRated = speedProgress.filter((item) => item.state === "done").length;
  // Speed Dating creates assignments when ratings are saved. The roster owns
  // this workflow, including rating changes until close.
  // Inline Group Case observations use SUBMITTED as a persistence state, not
  // immutable completion. Their own workspace owns quality and editability.
  const assignmentRows = (assignments ?? []).filter((assignment) => !["SPEED_DATING", "GROUP_CASE"].includes(assignment.rounds.kind));
  const openAssignments = assignmentRows.filter(isReady);
  const acknowledgedRubrics = new Set(calibrationStates.filter((state) => state.acknowledgedAt).map((state) => state.rubricId));
  const visible = assignmentRows
    .filter((assignment) => !activeRoundFilter || assignment.rounds.kind === activeRoundFilter)
    .sort((a, b) => {
      const rank = (assignment: typeof a) => isReady(assignment) ? 0 : isSubmitted(assignment) ? 2 : ["RECUSED", "MISSED"].includes(assignment.status) ? 3 : 1;
      const stateOrder = rank(a) - rank(b);
      if (stateOrder) return stateOrder;
      const deadlineA = a.rounds.closes_at ? new Date(a.rounds.closes_at).getTime() : Number.POSITIVE_INFINITY;
      const deadlineB = b.rounds.closes_at ? new Date(b.rounds.closes_at).getTime() : Number.POSITIVE_INFINITY;
      return deadlineA - deadlineB || a.applications.pnms.name.localeCompare(b.applications.pnms.name);
    });
  const eligibleAssignmentIds = visible.flatMap((assignment) => {
    if (!isReady(assignment) || assignment.rounds.kind === "TAKE_HOME") return [];
    const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
    return rubric && acknowledgedRubrics.has(rubric.id) ? [assignment.id] : [];
  });
  const selectedAssignmentId = selectedEvaluationAssignment(eligibleAssignmentIds, requestedAssignmentId);
  const cycleEventIds = new Set((cycleEvents ?? []).map((event) => event.id));
  const selectedCycleGradingEvents = (gradingEvents ?? []).filter((event) => cycleEventIds.has(event.event_id));
  const gradingEvent = selectedCycleGradingEvents.find((row) => row.grading_open) ?? selectedCycleGradingEvents[0];
  const currentWorkspace = withWorkspaceCycle(activeRoundFilter ? `/member?round=${activeRoundFilter}` : "/member", cycleId);
  const calibrationTasks = Array.from(new Map(openAssignments.flatMap((assignment) => {
    const rubric = [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
    return rubric && !acknowledgedRubrics.has(rubric.id)
      ? [[assignment.rounds.id, {
        href: `/member/calibration/${assignment.rounds.id}?return=${encodeURIComponent(currentWorkspace)}`,
        label: `Calibrate for ${assignment.rounds.name}`,
        review: { kind: "calibration" as const, id: assignment.rounds.id },
        detail: `Review rubric version ${rubric.version} before evaluating applicants`,
        dueAt: assignment.rounds.closes_at ? taskDeadline(assignment.rounds.closes_at) - 1 : Number.POSITIVE_INFINITY,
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
      const review = { kind: "evaluation" as const, id: assignment.id, roundId: assignment.rounds.id };
      return [{
        href: assignment.rounds.kind === "TAKE_HOME" ? reviewTaskHref(review, cycleId) : evaluationTaskHref(assignment.id),
        review,
        label: `Evaluate ${assignment.applications.pnms.name}`,
        detail: assignment.rounds.closes_at ? `${assignment.rounds.name} · closes ${formatDeadline(assignment.rounds.closes_at)}` : assignment.rounds.name,
        dueAt: assignment.rounds.closes_at ? new Date(assignment.rounds.closes_at).getTime() : Number.POSITIVE_INFINITY,
      }];
    }),
    ...(screeningQueue.data ?? [])
      .filter((item) => item.assignment_status === "ASSIGNED")
      .map((item) => ({
        href: `/member/screening/${item.assignment_id}`,
        review: { kind: "screening" as const, id: item.assignment_id },
        label: `Screen candidate ${item.candidate_code}`,
        detail: screeningProgress ? screeningDeadlineLabel(screeningProgress.deadline) : "First read",
        dueAt: taskDeadline(screeningProgress?.deadline),
      })),
    ...(gradingEvent?.grading_open
      ? [{
        href: `/member/event?event=${encodeURIComponent(gradingEvent.event_id)}`,
        label: `Add observations from ${gradingEvent.event_name}`,
        detail: "Qualitative observations are open now",
        dueAt: Number.POSITIVE_INFINITY,
      }]
      : []),
    ...(speedDatingOpen && canGradeRoundWork && !speedDatingComplete
      ? [{
          href: "/member/speed-dating",
          review: { kind: "speed-dating" as const, id: speedDating.id },
          label: "Grade Speed Dating",
          detail: [
            speedProgress.length ? `${speedRated} of ${speedProgress.length} rated` : null,
            speedDating.closes_at ? `Closes ${formatDeadline(speedDating.closes_at)} · each rating saves separately` : "Search the applicants in front of you. Each rating saves separately.",
          ].filter(Boolean).join(" · "),
          dueAt: taskDeadline(speedDating.closes_at),
          progress: speedProgress.length ? speedProgress : undefined,
        }]
      : []),
    ...(groupCaseRound && groupCaseState?.kind === "active" && canGradeRoundWork && !groupCaseComplete
      ? [{
          href: withWorkspaceCycle("/member/group-case", cycleId),
          review: { kind: "group-case" as const, id: groupCaseRound.id },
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
        detail: !ballotProgress.length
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
  const editableRoundWork = [
    ...(speedDatingComplete ? [{ href: "/member/speed-dating", label: "Edit Speed Dating ratings" }] : []),
    ...(groupCaseComplete ? [{ href: "/member/group-case", label: "Edit Group Case observations" }] : []),
  ];
  const recentCompletions = assignmentRows
    .filter(isSubmitted)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 6);
  const assignmentHeading = "Assigned evaluations";
  const unfinishedAssignments = visible.filter((assignment) => !isSubmitted(assignment));
  return {
    tasks, availableWork, preparation, editableRoundWork, groupCaseState, canGradeRoundWork, isScreeningReviewer,
    visible, unfinishedAssignments, recentCompletions, selectedAssignmentId, acknowledgedRubrics,
    activeRoundFilter, currentWorkspace, applications, buddySlots, profile, assignmentHeading,
    ballotProgress, speedDatingRoster, groupCaseRoster,
  };
}
