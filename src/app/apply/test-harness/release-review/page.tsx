import { headers } from "next/headers";
import Link from "@/components/workspace-link";
import { notFound } from "next/navigation";
import { z } from "zod";
import NeedsYou from "@/app/admin/needs-you";
import CalibrationForm from "@/app/member/calibration/[roundId]/calibration-form";
import SpeedDatingRoster from "@/app/member/speed-dating/speed-dating-roster";
import { isSpeedDatingRoster, type SpeedDatingRoster as SpeedRoster } from "@/lib/speed-dating-roster";
import EvaluationForm from "@/app/member/evaluation-form";
import { memberTaskHref, reviewRoundPath, reviewWorkTasks, selectReviewTask } from "@/app/member/work-tasks";
import { switchedWorkspaceHref, withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";

const path = "/apply/test-harness/release-review";
const id = z.string().min(1).max(240);
const rubric = z.object({
  id, minimumObservedCriteria: z.number(), criteria: z.array(z.object({
    id, name: id, description: z.string(), required: z.boolean(), weight: z.number(),
  })),
});
const fixture = z.object({
  alternateCycleId: id.optional(),
  speedDatingRoster: z.custom<SpeedRoster>(isSpeedDatingRoster).nullable().optional(),
  tasks: z.array(z.object({
    href: z.string().startsWith("/member"), label: id, detail: z.string(), dueAt: z.number().nullable(),
    review: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("calibration"), id }),
      z.object({ kind: z.literal("evaluation"), id, roundId: id }),
      z.object({ kind: z.literal("speed-dating"), id }),
    ]),
  })),
  rubrics: z.record(id, rubric),
});
const harnessHref = (href: string) => path + href.slice("/review".length);

export default async function ReleaseReviewHarness({ searchParams }: {
  searchParams: Promise<{ cycleId?: string; round?: string; task?: string }>;
}) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const { cycleId, round, task } = await searchParams;
  const header = (await headers()).get("x-mecg-synthetic-review");
  if (!cycleId || !header || header.length > 10_000) notFound();
  let snapshot;
  try {
    snapshot = fixture.parse(JSON.parse(header));
  } catch {
    notFound();
  }
  const tasks = snapshot.tasks.map((entry) => ({ ...entry, dueAt: entry.dueAt ?? Number.POSITIVE_INFINITY }));
  const selected = selectReviewTask(reviewWorkTasks(tasks, false), task, round);
  const review = selected?.review;
  const currentRubric = review && snapshot.rubrics[review.kind === "evaluation" ? review.roundId : review.id];
  const reviewQuery = new URLSearchParams();
  if (round) reviewQuery.set("round", round);
  if (task) reviewQuery.set("task", task);

  return <main className="mx-auto max-w-3xl p-6">
    {snapshot.alternateCycleId && <Link href={harnessHref(switchedWorkspaceHref(`/review?${reviewQuery}`, snapshot.alternateCycleId))}>Switch synthetic cycle</Link>}
    <nav aria-label="My Work">
      {tasks.map((entry) => <Link key={entry.label} href={harnessHref(memberTaskHref(entry, cycleId))}>{entry.label}</Link>)}
    </nav>
    <NeedsYou key={cycleId} cycleId={cycleId} viewerId="synthetic-release-reviewer" tasks={tasks} board={[]} />
    {!review ? <h1>No reviews waiting</h1>
      : review.kind === "speed-dating" && snapshot.speedDatingRoster
        ? <SpeedDatingRoster initial={snapshot.speedDatingRoster} focusedReview />
      : currentRubric && <section key={review.id}>
        <h1>{selected?.label}</h1>
        {review.kind === "calibration"
          ? <CalibrationForm roundId={review.id} rubricId={currentRubric.id} continueReview
            returnTo={harnessHref(withWorkspaceCycle(reviewRoundPath(review.id), cycleId))} />
          : <EvaluationForm assignmentId={review.id} criteria={currentRubric.criteria}
            minimumObservedCriteria={currentRubric.minimumObservedCriteria} />}
      </section>}
    <HarnessReady />
  </main>;
}
