export type GroupCaseResults = {
  roundId: string;
  roundName: string;
  roundStatus: string;
  scoresVisible?: boolean;
  criteria: Array<{ id: string; key: string; name: string; weight: number; position: number; required: boolean }>;
  summary: { applicants: number; graded: number; graders: number; evaluations: number; saved: number; savedEvaluations: number };
  applicants: Array<{
    applicationId: string;
    name: string;
    status: string;
    groupName: string | null;
    count: number;
    requiredEvaluations?: number;
    savedCount: number;
    completionStatus: "PENDING" | "REVIEW" | "COMPLETE";
    mean: number | null;
    criterionMeans: Record<string, number | null>;
    evaluations: Array<{
      evaluatorId: string;
      evaluatorName: string;
      weighted: number | null;
      valid: boolean;
      coverage: number;
      minimumObserved: number;
      missingRequired: string[];
      scoredCount: number;
      criteriaCount: number;
      scores: Record<string, number | null>;
      note: string;
      submittedAt: string | null;
    }>;
  }>;
  graders: Array<{ evaluatorId: string; evaluatorName: string; count: number; savedCount: number; mean: number | null; notes: number }>;
};

type Evaluation = GroupCaseResults["applicants"][number]["evaluations"][number];

export function evaluationPrerequisites(evaluation: Evaluation) {
  const facts = [`${evaluation.scoredCount}/${evaluation.criteriaCount} criteria · ${Math.round(evaluation.coverage * 100)}% weighted coverage`];
  if (evaluation.valid) return `${facts[0]} · Valid evaluation`;
  if (evaluation.missingRequired.length) facts.push(`Required: ${evaluation.missingRequired.join(", ")}`);
  if (evaluation.scoredCount < evaluation.minimumObserved) facts.push(`Needs ${evaluation.minimumObserved} observed criteria`);
  if (evaluation.coverage < 0.75) facts.push("Needs 75% weighted coverage");
  return facts.join(" · ");
}

export function roundPrerequisites(applicant: GroupCaseResults["applicants"][number]) {
  const required = applicant.requiredEvaluations ?? 2;
  const reviewers = required === 1 ? "reviewer" : "reviewers";
  if (applicant.savedCount === 0) return `No observations saved · Needs ${required} valid independent ${reviewers}`;
  if (applicant.completionStatus === "REVIEW") return "Review requirement met · Score spread needs review";
  if (applicant.completionStatus === "COMPLETE") return "Review requirement met · Freeze and decision checks still apply";
  const invalid = applicant.evaluations.filter((evaluation) => !evaluation.valid);
  const missingRequired = [...new Set(invalid.flatMap((evaluation) => evaluation.missingRequired))];
  const facts = [`${applicant.count}/${required} valid independent evaluators`];
  if (invalid.some((evaluation) => evaluation.coverage < 0.75)) facts.push("Incomplete weighted coverage");
  if (missingRequired.length) facts.push(`Missing required: ${missingRequired.join(", ")}`);
  if (invalid.some((evaluation) => evaluation.scoredCount < evaluation.minimumObserved)) facts.push("Too few observed criteria");
  return facts.join(" · ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}
function isNumberMap(value: unknown): value is Record<string, number | null> {
  return isRecord(value) && Object.values(value).every(isNullableNumber);
}
function isEvaluation(value: unknown, scoresVisible: boolean): value is Evaluation {
  return isRecord(value)
    && typeof value.evaluatorId === "string" && typeof value.evaluatorName === "string"
    && typeof value.valid === "boolean" && isNullableNumber(value.weighted)
    && ((scoresVisible && value.valid) === (value.weighted !== null))
    && typeof value.coverage === "number" && value.coverage >= 0 && value.coverage <= 1
    && isCount(value.minimumObserved) && isCount(value.scoredCount) && isCount(value.criteriaCount)
    && Array.isArray(value.missingRequired) && value.missingRequired.every((name: unknown) => typeof name === "string")
    && (!value.valid || (value.coverage >= 0.75 && value.scoredCount >= value.minimumObserved && value.missingRequired.length === 0))
    && isNumberMap(value.scores) && typeof value.note === "string"
    && (scoresVisible || (Object.keys(value.scores).length === 0 && value.note === ""))
    && (value.submittedAt === null || typeof value.submittedAt === "string");
}
function isApplicant(value: unknown, scoresVisible: boolean): value is GroupCaseResults["applicants"][number] {
  if (!isRecord(value) || !isCount(value.count) || !isNullableNumber(value.mean)) return false;
  const required = value.requiredEvaluations === undefined ? 2 : value.requiredEvaluations;
  if (!isCount(required) || required < 1 || required > 10) return false;
  if (!Array.isArray(value.evaluations) || !value.evaluations.every((evaluation) => isEvaluation(evaluation, scoresVisible))) return false;
  const validEvaluators = new Set(value.evaluations.filter((evaluation) => evaluation.valid).map((evaluation) => evaluation.evaluatorId));
  if (validEvaluators.size !== value.count || value.evaluations.length !== value.savedCount) return false;
  const complete = value.count >= required;
  return typeof value.applicationId === "string" && typeof value.name === "string" && typeof value.status === "string"
    && (value.groupName === null || typeof value.groupName === "string")
    && isCount(value.savedCount) && value.savedCount >= value.count
    && (complete ? value.completionStatus === "COMPLETE" || (scoresVisible && value.completionStatus === "REVIEW") : value.completionStatus === "PENDING")
    && ((scoresVisible && complete) === (value.mean !== null))
    && isNumberMap(value.criterionMeans) && (scoresVisible || Object.keys(value.criterionMeans).length === 0);
}

/** Validate RPC evidence at the boundary; a shallow shape must not label partial evidence complete. */
export function isGroupCaseResults(value: unknown): value is GroupCaseResults {
  if (!isRecord(value) || (value.scoresVisible !== undefined && typeof value.scoresVisible !== "boolean")) return false;
  const scoresVisible = value.scoresVisible !== false;
  return typeof value.roundId === "string" && typeof value.roundName === "string" && typeof value.roundStatus === "string"
    && isRecord(value.summary) && [value.summary.applicants, value.summary.graded, value.summary.graders, value.summary.evaluations, value.summary.saved, value.summary.savedEvaluations].every(isCount)
    && Array.isArray(value.criteria) && value.criteria.every((criterion: unknown) => isRecord(criterion)
      && typeof criterion.id === "string" && typeof criterion.key === "string" && typeof criterion.name === "string"
      && typeof criterion.weight === "number" && criterion.weight > 0 && Number.isFinite(criterion.weight)
      && isCount(criterion.position) && typeof criterion.required === "boolean")
    && Array.isArray(value.applicants) && value.applicants.every((applicant) => isApplicant(applicant, scoresVisible))
    && Array.isArray(value.graders) && value.graders.every((grader: unknown) => isRecord(grader)
      && typeof grader.evaluatorId === "string" && typeof grader.evaluatorName === "string"
      && isCount(grader.count) && isCount(grader.savedCount) && isNullableNumber(grader.mean) && (scoresVisible || grader.mean === null) && isCount(grader.notes));
}
