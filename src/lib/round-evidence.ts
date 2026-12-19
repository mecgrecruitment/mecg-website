import { aggregateRound, scoreEvaluation, type CriterionInput } from "./evaluation.js";

import type { Tables } from "@/lib/supabase/database.types";

type EvaluationEvidence = Pick<Tables<{ schema: "rush" }, "evaluations">, "id" | "status" | "rubric_id" | "version" | "voided_at"> & {
  criterion_ratings: Array<Pick<Tables<{ schema: "rush" }, "criterion_ratings">, "criterion_id" | "score">>;
};
type AssignmentEvidence = {
  round_id: string;
  evaluator_id: string;
  evaluations: EvaluationEvidence[];
};
type RoundRubric = {
  id: string;
  minimum_observed_criteria: number;
  rubric_criteria: CriterionInput[];
};

/** One latest nonvoid observation per independent evaluator, using the frozen rubric contract. */
export function roundEvidence({ roundId, rubric, assignments }: {
  roundId: string;
  rubric: RoundRubric | undefined;
  assignments: AssignmentEvidence[];
}) {
  type VersionedEvidence = EvaluationEvidence & { version: number };
  const latestByEvaluator = new Map<string, VersionedEvidence>();
  for (const assignment of assignments) {
    if (assignment.round_id !== roundId) continue;
    const latest = assignment.evaluations
      .filter((evaluation): evaluation is VersionedEvidence =>
        evaluation.id !== null && evaluation.version !== null && evaluation.voided_at === null)
      .reduce<VersionedEvidence | undefined>((current, evaluation) =>
        !current || evaluation.version > current.version ? evaluation : current, undefined);
    if (!latest) continue;
    const existing = latestByEvaluator.get(assignment.evaluator_id);
    // The database enforces one assignment per evaluator; grouping here also
    // keeps duplicate transport rows from manufacturing independent evidence.
    if (!existing || latest.version > existing.version) latestByEvaluator.set(assignment.evaluator_id, latest);
  }
  const scored = [];
  let lockedEvaluations = 0;
  for (const evaluation of latestByEvaluator.values()) {
    if (!rubric || evaluation.rubric_id !== rubric.id || (evaluation.status !== "SUBMITTED" && evaluation.status !== "LOCKED")) continue;
    const result = scoreEvaluation(rubric.rubric_criteria,
      evaluation.criterion_ratings.flatMap((rating) =>
        rating.criterion_id === null ? [] : [{ criterionId: rating.criterion_id, score: rating.score }]),
      rubric.minimum_observed_criteria);
    scored.push(result);
    if (evaluation.status === "LOCKED" && result.valid) lockedEvaluations += 1;
  }
  return { aggregate: aggregateRound(scored), lockedEvaluations };
}
