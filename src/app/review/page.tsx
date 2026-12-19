import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import WorkspaceHeader from "@/components/workspace-header";
import { requireMember } from "@/lib/auth";
import { loadMemberWork } from "@/lib/member-work";
import { createClient } from "@/lib/supabase/server";
import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import RoundCalibration from "../member/calibration/[roundId]/round-calibration";
import EvaluationForm from "../member/evaluation-form";
import GroupCaseWorkspace from "../member/group-case/workspace";
import ScreeningAssignmentDesk from "../member/screening/[assignmentId]/assignment-desk";
import SpeedDatingWorkspace from "../member/speed-dating/workspace";
import TakeHomeSubmissionFiles from "./take-home-submission-files";
import { reviewRoundPath, reviewTaskHref, reviewTaskKey, reviewWorkTasks, selectReviewTask } from "../member/work-tasks";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ task?: string | string[]; round?: string | string[] }> }) {
  const [user, { task, round }] = await Promise.all([requireMember(), searchParams]);
  const membership = await selectWorkspaceMembership(user, ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"]);
  if (!membership) return <main className="workspace-private workspace-stack mx-auto max-w-3xl">
    <WorkspaceHeader eyebrow="My Work" title="Review" description="There is no review workspace for this cycle." />
    <Link href="/member" className="button-secondary">Return to My Work</Link>
  </main>;

  const { cycleId } = membership;
  const supabase = await createClient();
  const { tasks, visible, isScreeningReviewer, speedDatingRoster, groupCaseRoster } = await loadMemberWork({ supabase, user, membership, full: false });
  const reviews = reviewWorkTasks(tasks, isScreeningReviewer);
  const selected = selectReviewTask(reviews, task, round);
  const memberHref = withWorkspaceCycle("/member", cycleId);
  if (!selected) return <main className="workspace-private workspace-stack mx-auto max-w-3xl">
    <WorkspaceHeader eyebrow={membership.cycle.name} title="No reviews waiting" description="New work appears when a round opens or a review is assigned." />
    <Link href={memberHref} className="button-secondary">Return to My Work</Link>
  </main>;

  let work: React.ReactNode;
  switch (selected.review.kind) {
    case "calibration":
      work = <RoundCalibration roundId={selected.review.id} returnPath={reviewRoundPath(selected.review.id)} />;
      break;
    case "screening":
      work = <ScreeningAssignmentDesk assignmentId={selected.review.id} cycleId={cycleId} cycleName={membership.cycle.name} returnToReview />;
      break;
    case "speed-dating":
      work = <SpeedDatingWorkspace focusedReview rosterFromQueue={speedDatingRoster} />;
      break;
    case "group-case":
      work = <GroupCaseWorkspace focusedReview rosterFromQueue={groupCaseRoster} />;
      break;
    case "evaluation": {
      const assignment = visible.find((item) => item.id === selected.review.id);
      const rubric = assignment && [...assignment.rounds.rubrics].sort((a, b) => b.version - a.version)[0];
      const submission = assignment?.rounds.kind === "TAKE_HOME"
        ? await supabase.rpc("list_take_home_review_files", { target_assignment_id: assignment.id })
        : null;
      work = rubric && assignment ? (
        <main className="workspace-private workspace-stack mx-auto max-w-3xl">
          <WorkspaceHeader eyebrow={assignment.rounds.name} title={assignment.applications.pnms.name} description={selected.detail} />
          {submission && (
            <TakeHomeSubmissionFiles assignmentId={assignment.id} files={submission.error ? null : submission.data} />
          )}
          <EvaluationForm
            key={assignment.id}
            assignmentId={assignment.id}
            criteria={[...rubric.rubric_criteria].sort((a, b) => a.position - b.position)}
            minimumObservedCriteria={rubric.minimum_observed_criteria}
          />
        </main>
      ) : (
        <main className="workspace-private workspace-stack mx-auto max-w-3xl">
          <WorkspaceHeader eyebrow={membership.cycle.name} title="Review unavailable" description="Reload to check the current assignment and scoring guide." />
        </main>
      );
      break;
    }
  }

  return <>
    <nav aria-label="Review navigation" className="workspace-focus-context mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-3">
      <Link href={memberHref}>My Work</Link>
      {reviews.length > 1 && <details>
        <summary className="min-h-11 cursor-pointer py-3">Switch review task</summary>
        <ul className="space-y-1 pb-2">
          {reviews.map((item) => (
            <li key={reviewTaskKey(item.review)}>
              <Link
                href={reviewTaskHref(item.review, cycleId)}
                aria-current={item === selected ? "page" : undefined}
                className="inline-flex min-h-11 items-center underline underline-offset-4"
              >{item.label}</Link>
            </li>
          ))}
        </ul>
      </details>}
    </nav>
    {work}
  </>;
}
