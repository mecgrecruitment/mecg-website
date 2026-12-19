import { notFound } from "next/navigation";
import { z } from "zod";
import ApplicationForm from "../../application-form";
import { parseApplicationDraftSnapshot } from "../../application-server-draft";
import HarnessReady from "../harness-ready";
import CalibrationForm from "@/app/member/calibration/[roundId]/calibration-form";
import SpeedDatingRoster from "@/app/member/speed-dating/speed-dating-roster";
import { isSpeedDatingRoster, type SpeedDatingRoster as Roster } from "@/lib/speed-dating-roster";
import ScreeningReviewForm from "@/app/member/screening/[assignmentId]/screening-review-form";
import EvaluationForm from "@/app/member/evaluation-form";
import TakeHomeSubmissionFiles from "@/app/review/take-home-submission-files";
import DeliberationDeck from "@/app/admin/hash/deliberate/deliberation-deck";
import DecisionForm, { ApprovalButton, ReleaseButton } from "@/app/admin/decision-form";
import { OfferButtons } from "@/app/applicant/actions";
import { CycleArchivePanel } from "@/components/cycle-records";
import { gradTermBaseYear } from "@/lib/grad-term";

export const dynamic = "force-dynamic";

const id = z.string().min(1).max(240);
const fixtureSchema = z.discriminatedUnion("stage", [
  z.object({
    stage: z.literal("application"), cycleId: id, applicantId: id, email: z.string().email(), draft: z.unknown(),
    questions: z.array(z.object({
      key: id, prompt: z.string(), inputType: z.string(), required: z.boolean(),
      options: z.array(z.string()), maxWords: z.number().nullable(),
    })),
  }),
  z.object({
    stage: z.literal("evaluation"), assignmentId: id, criterionId: id, roundId: id, rubricId: id, calibrated: z.boolean(),
    submissionFiles: z.array(z.object({ document_id: id, file_name: id })).optional(),
  }),
  z.object({
    stage: z.literal("screening"), cycleId: id, assignmentId: id,
    criteria: z.array(z.object({
      id, key: id, name: id, description: z.string(), weight: z.number(), required: z.boolean(),
    })),
  }),
  z.object({ stage: z.literal("speed-dating"), roster: z.custom<Roster>(isSpeedDatingRoster) }),
  z.object({ stage: z.literal("final-hash"), cycleId: id, applicationId: id }),
  z.object({ stage: z.literal("decision"), applicationId: id }),
  z.object({ stage: z.literal("approval"), decisionId: id }),
  z.object({ stage: z.literal("release"), decisionId: id }),
  z.object({ stage: z.literal("offer"), applicationId: id }),
  z.object({ stage: z.literal("archive"), cycleId: id }),
]);

function fixtureFrom(value: string | undefined) {
  if (!value || value.length > 20_000) notFound();
  try {
    return fixtureSchema.parse(JSON.parse(value));
  } catch {
    notFound();
  }
}

export default async function ReleaseCycleHarness({ searchParams }: { searchParams: Promise<{ fixture?: string }> }) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const fixture = fixtureFrom((await searchParams).fixture);
  let work;
  switch (fixture.stage) {
    case "application": {
      const draft = parseApplicationDraftSnapshot(fixture.draft);
      if (!draft) notFound();
      work = <ApplicationForm
        initialName={draft.draft.name} email={fixture.email} userId={fixture.applicantId}
        cycleOpen preOpenLabel={null} cycleId={fixture.cycleId} cycleName="Synthetic release cycle"
        questions={fixture.questions} initialDraft={draft.draft} initialRevision={draft.revision}
        headshotSupported={false} gradBaseYear={gradTermBaseYear(new Date())}
      />;
      break;
    }
    case "evaluation": {
      const query = new URLSearchParams({ fixture: JSON.stringify({ ...fixture, calibrated: true }) });
      work = fixture.calibrated
        ? <>
          {fixture.submissionFiles && <TakeHomeSubmissionFiles assignmentId={fixture.assignmentId} files={fixture.submissionFiles} />}
          <EvaluationForm assignmentId={fixture.assignmentId} minimumObservedCriteria={1} criteria={[
            { id: fixture.criterionId, name: "Evidence", description: "Use observed evidence.", required: true, weight: 100 },
          ]} />
        </>
        : <CalibrationForm roundId={fixture.roundId} rubricId={fixture.rubricId}
          returnTo={`/apply/test-harness/release-cycle?${query}`} continueReview />;
      break;
    }
    case "screening":
      work = <ScreeningReviewForm assignmentId={fixture.assignmentId} cycleId={fixture.cycleId} criteria={fixture.criteria} returnToReview />;
      break;
    case "speed-dating": work = <SpeedDatingRoster initial={fixture.roster} focusedReview />; break;
    case "final-hash":
      work = <DeliberationDeck
        cycleId={fixture.cycleId} stage="FINAL" canOperate canDecide showIdentity={false}
        canViewLiveSplit={false} initialPresentingId={null} entries={[{
          id: fixture.applicationId, name: "Synthetic Hash candidate", major: null, classYear: null,
          status: "SUBMITTED", result: null, groupName: null, groupCase: null,
          speedDating: null, rounds: [], finalScore: null, impressions: null, decision: null,
        }]}
      />;
      break;
    case "decision": work = <DecisionForm applicationId={fixture.applicationId} />; break;
    case "approval": work = <ApprovalButton decisionId={fixture.decisionId} status="APPROVED" />; break;
    case "release": work = <ReleaseButton decisionId={fixture.decisionId} />; break;
    case "offer": work = <OfferButtons applicationId={fixture.applicationId} initialResponse={null} />; break;
    case "archive": work = <CycleArchivePanel cycleId={fixture.cycleId} status="CLOSED" />; break;
  }
  return <main className="mx-auto max-w-3xl p-6">{work}<HarnessReady /></main>;
}
