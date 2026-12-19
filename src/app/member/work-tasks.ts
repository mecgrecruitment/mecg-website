import type { TallyItem } from "@/components/tally-strip";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";

type ReviewTarget =
  | { kind: "evaluation"; id: string; roundId: string }
  | { kind: "calibration" | "screening" | "speed-dating" | "group-case"; id: string };

export type MemberWorkTask = {
  href: string;
  label: string;
  detail: string;
  dueAt: number;
  action?: "Start" | "Continue" | "Open ballot";
  // The member's own progress only; never anyone else's votes or scores.
  progress?: readonly TallyItem[];
  review?: ReviewTarget;
};

export function reviewTaskKey(target: ReviewTarget) {
  return `${target.kind}:${target.id}`;
}

export function reviewTaskHref(target: ReviewTarget, cycleId: string) {
  const query = new URLSearchParams({ task: reviewTaskKey(target) });
  if (target.kind === "evaluation") query.set("round", target.roundId);
  if (target.kind === "calibration") query.set("round", target.id);
  return withWorkspaceCycle(`/review?${query}`, cycleId);
}

export function memberTaskHref(task: MemberWorkTask, cycleId: string) {
  return task.review ? reviewTaskHref(task.review, cycleId) : withWorkspaceCycle(task.href, cycleId);
}

export function reviewRoundPath(roundId: string) {
  return `/review?${new URLSearchParams({ round: roundId })}`;
}

export function reviewWorkTasks(tasks: readonly MemberWorkTask[], isScreeningReviewer: boolean) {
  return tasks.flatMap((task) =>
    task.review && (!isScreeningReviewer || task.review.kind === "screening") ? [{ ...task, review: task.review }] : [],
  );
}

type ReviewTask = ReturnType<typeof reviewWorkTasks>[number];

export function selectReviewTask(
  reviews: readonly ReviewTask[],
  task: string | string[] | undefined,
  round: string | string[] | undefined,
): ReviewTask | undefined {
  const explicitTask = reviews.find((item) => reviewTaskKey(item.review) === task);
  if (explicitTask) return explicitTask;
  // Older calibration links did not carry a separate round parameter.
  const preferredRound = typeof round === "string" ? round
    : typeof task === "string" && task.startsWith("calibration:") ? task.slice("calibration:".length) : null;
  const roundTask = preferredRound ? reviews.find(({ review }) => {
    if (review.kind === "screening") return false;
    return (review.kind === "evaluation" ? review.roundId : review.id) === preferredRound;
  }) : undefined;
  return roundTask ?? reviews[0];
}

// Missing deadlines stay last; availability is not an invented due date.
export function taskDeadline(deadline: string | null | undefined) {
  if (!deadline) return Number.POSITIVE_INFINITY;
  const time = new Date(deadline).getTime();
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

export function roundWorkOpen(round: { status: string; closes_at: string | null }, now = Date.now()) {
  const closesAt = taskDeadline(round.closes_at);
  return round.status === "ACTIVE" && (!round.closes_at || Number.isFinite(closesAt) && closesAt >= now);
}

export function orderedWorkTasks(tasks: readonly MemberWorkTask[]) {
  return [...tasks].sort((a, b) => a.dueAt - b.dueAt || a.label.localeCompare(b.label));
}
