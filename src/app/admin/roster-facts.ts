import type { PipelineStatus } from "@/lib/workflow";

// One plain sentence about what an operator does next for an applicant in this
// stage. Derived from the status alone, so it is safe to show to every role.
const NEXT_ACTION: Record<PipelineStatus, string> = {
  SUBMITTED: "Review the application and decide eligibility.",
  NEEDS_INFO: "Waiting on the applicant. Follow up if they have not replied.",
  ELIGIBLE: "Advance to Speed Dating when the cohort is set.",
  INVITED: "Speed Dating evaluations are under way.",
  GROUP_CASE: "Group Case is under way.",
  IN_PROCESS: "Interview evaluations are under way.",
  FINAL_REVIEW: "Take to the Hash vote for a decision.",
  OFFERED: "Offer sent. Open the dossier for their response.",
  WAITLISTED: "No action until a spot opens.",
  REJECTED: "No action needed.",
  WITHDRAWN: "No action needed.",
};

export function nextActionFor(status: PipelineStatus, hasResume: boolean) {
  const action = NEXT_ACTION[status];
  return status === "SUBMITTED" && !hasResume ? `${action} Resume is still missing.` : action;
}

export type EvaluationCounts = { submitted: number; total: number };

/** "3 of 4 submitted", "None assigned", or null when the viewer may not see scores. */
export function evaluationSummary(counts: EvaluationCounts | null | undefined) {
  if (!counts) return null;
  if (counts.total === 0) return "None assigned";
  return `${counts.submitted} of ${counts.total} submitted`;
}

type AssignmentRow = { application_id: string; evaluations: { status: string; voided_at: string | null }[] | null };

/**
 * Per-application totals from assignment rows. An evaluation counts as submitted
 * when it is SUBMITTED or LOCKED and not voided; every assignment counts toward the total.
 */
export function tallyEvaluations(rows: readonly AssignmentRow[]): Map<string, EvaluationCounts> {
  const counts = new Map<string, EvaluationCounts>();
  for (const row of rows) {
    const entry = counts.get(row.application_id) ?? { submitted: 0, total: 0 };
    entry.total += 1;
    if ((row.evaluations ?? []).some((evaluation) => !evaluation.voided_at && (evaluation.status === "SUBMITTED" || evaluation.status === "LOCKED"))) entry.submitted += 1;
    counts.set(row.application_id, entry);
  }
  return counts;
}
