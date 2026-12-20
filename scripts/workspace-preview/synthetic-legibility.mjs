// Synthetic examples for the read-only workspace preview. No production
// component imports them. This report is a separate historical scenario,
// independent of the six-person roster used for navigation.
export const syntheticCycleReport = {
  available: true,
  advisoryOnly: true,
  minimumCohort: 5,
  funnel: [
    { key: "started", label: "Started", count: 128 },
    { key: "submitted", label: "Submitted", count: 108 },
    { key: "reviewed", label: "Reviewed", count: 104 },
    { key: "decided", label: "Decision released", count: 52 },
    { key: "offered", label: "Offered", count: 16 },
    { key: "accepted", label: "Accepted", count: 12 },
  ],
  rounds: [
    { roundName: "Application review", assigned: 208, completed: 200, applicantCount: 104, completionRate: 96.2 },
    { roundName: "Speed Dating", assigned: 96, completed: 88, applicantCount: 48, completionRate: 91.7 },
    { roundName: "Group Case", assigned: 48, completed: 48, applicantCount: 24, completionRate: 100 },
    { roundName: "Additional interviews", assigned: 0, completed: 0, applicantCount: 0, completionRate: null },
  ],
  // 4×4 + 6×8 + 16×12 + 6×16 = 352 assignments across 32 reviewers.
  workload: {
    suppressed: false, evaluatorCount: 32, medianAssignments: 12,
    buckets: [
      { label: "1–4", evaluatorCount: 4 },
      { label: "5–9", evaluatorCount: 6 },
      { label: "10–14", evaluatorCount: 16 },
      { label: "15+", evaluatorCount: 6 },
    ],
  },
  evaluatorSignals: {
    suppressed: false, evaluatorCount: 28, medianConsistency: 0.63,
    medianAbsoluteDrift: 0.3, highVarianceCount: 6, highDriftCount: 4,
  },
  criteria: [
    { roundName: "Application review", criterionName: "Evidence of collaboration", average: 3.86, spread: 0.75, ratingCount: 200, suppressed: false },
    { roundName: "Application review", criterionName: "Clarity of reasoning", average: 3.72, spread: 0.92, ratingCount: 197, suppressed: false },
    { roundName: "Speed Dating", criterionName: "Listening and follow-up questions", average: 3.95, spread: 0.8, ratingCount: 88, suppressed: false },
    { roundName: "Group Case", criterionName: "Connecting the team’s analysis to a recommendation", average: 3.82, spread: 0.87, ratingCount: 48, suppressed: false },
    { roundName: "Group Case", criterionName: "Additional observation", average: null, spread: null, ratingCount: 3, suppressed: true },
  ],
};

// The two Speed Dating reviews mostly agree. The two Group Case scores
// differ enough to trigger the existing review rule. One is still unlocked.
export function syntheticReviewEvidence(rubricId) {
  return [
    ["preview-speed", 4, 4], ["preview-speed", 4, 5],
    ["preview-group", 3, 3], ["preview-group", 5, 4],
  ].map(([roundId, first, second], index) => ({
    id: "sample-" + index, round_id: roundId, evaluator_id: "sample-rater-" + index,
    evaluations: [{
      id: "sample-form-" + index, status: index === 3 ? "SUBMITTED" : "LOCKED", rubric_id: rubricId,
      version: 1, voided_at: null, submitted_at: "2026-10-25T16:00:00Z",
      evaluator: { display_name: "Sample reviewer " + (index + 1) },
      criterion_ratings: [
        { criterion_id: "collaboration", score: first, note: "In the sample discussion, the applicant asked a teammate to explain their assumptions." },
        { criterion_id: "communication", score: second, note: "The final answer tied the recommendation to the sample data." },
      ],
    }],
  }));
}
