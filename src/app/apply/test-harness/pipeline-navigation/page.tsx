import { notFound } from "next/navigation";
import NeedsYou from "@/app/admin/needs-you";
import PipelineBoard from "@/app/admin/pipeline-board";
import RushEvaluationQueue from "@/app/admin/rush-evaluation-queue";
import CommandMenu from "@/components/workspace/command-menu";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";
export default async function PipelineNavigationHarness({ searchParams }: { searchParams: Promise<{ large?: string; alternateViewer?: string; needs?: string }> }) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const params = await searchParams;
  const large = params.large === "1";
  const viewerId = params.alternateViewer === "1" ? "synthetic-other-viewer" : "synthetic-viewer";
  const extraApplicants = large ? Array.from({ length: 151 }, (_, index) => ({
    id: `synthetic-${index}`,
    name: `Synthetic ${String(index + 1).padStart(3, "0")}`,
    contact: `person-${index}@example.invalid`,
    major: "Engineering",
    status: "ELIGIBLE" as const,
    submittedAt: "2026-10-16T12:00:00Z",
    submittedLabel: "Oct 16",
    hasResume: true,
    hasHeadshot: false,
  })) : [];
  return <main className="workspace-private workspace-stack"><h1>Synthetic attention queues</h1>
    {params.needs && Number.isFinite(Number(params.needs)) && <NeedsYou
      viewerId={viewerId}
      cycleId="synthetic-cycle"
      tasks={[{ href: "/review?task=synthetic", label: "Synthetic assigned review", detail: "Read the rubric before submitting.", dueAt: Number(params.needs) }]}
      board={[{ key: "synthetic-budget", href: "/admin/budget?cycleId=synthetic-cycle", count: 2, label: "Synthetic reimbursements", detail: "Approve or deny the requests." }]}
    />}
    <nav aria-label="Attention queues" className="flex flex-wrap gap-4">
      <a data-roster-queue href="?cycleId=synthetic-cycle&filter=SUBMITTED#applicants">New submissions</a>
      <a data-roster-queue href="?cycleId=synthetic-cycle&filter=FINAL_REVIEW#applicants">In final review</a>
      <a data-roster-queue href="?cycleId=synthetic-cycle&filter=MISSING_RESUME#applicants">Missing resumes</a>
    </nav>
    <CommandMenu
      destinations={[
        { href: "/admin?cycleId=synthetic-cycle", label: "Recruitment", group: "Go to" },
        { href: "/admin/screening?cycleId=synthetic-cycle", label: "Application review", group: "Go to" },
      ]}
      applicants={[
        { id: "eligible", label: "Eligible Example", contact: "eligible@example.invalid", hint: "Passed application round" },
        { id: "final", label: "Final Example", contact: "final@example.invalid", hint: "Up for a vote" },
      ]}
      applicantHref="/admin/applications/{id}?returnTo=%2Fadmin&cycleId=synthetic-cycle"
    />
    {large && <RushEvaluationQueue cycleId="synthetic-cycle" canOperate rounds={[
      { id: "done", name: "Completed interviews", kind: "INTERVIEW", status: "ACTIVE", total: 12, submitted: 12, open: 0 },
      { id: "live", name: "Group Case", kind: "GROUP_CASE", status: "ACTIVE", total: 32, submitted: 21, open: 8 },
      { id: "screening", name: "Application review", kind: "APPLICATION_SCREEN", status: "PUBLISHED", total: 0, submitted: 0, open: 0 },
      { id: "archived", name: "Frozen round", kind: "INTERVIEW", status: "FROZEN", total: 2, submitted: 0, open: 2 },
    ]} />}
    <PipelineBoard viewerId={viewerId} cycleId="synthetic-cycle" canAdvance canOperate={false} transitionHints={null} referralCount={0} showEvaluations applications={[
      { id: "eligible", name: "Eligible Example", contact: "eligible@example.invalid", major: "Engineering", status: "ELIGIBLE", submittedAt: "2026-10-16T12:00:00Z", submittedLabel: "Oct 16", hasResume: true, hasHeadshot: false, hasAccessibilityRequest: true },
      { id: "submitted", name: "Submitted Example", contact: "submitted@example.invalid", major: "Engineering", status: "SUBMITTED", submittedAt: "2026-10-16T12:00:00Z", submittedLabel: "Oct 16", hasResume: false, hasHeadshot: false },
      { id: "final", name: "Final Example", contact: "final@example.invalid", major: "Engineering", status: "FINAL_REVIEW", submittedAt: "2026-10-16T12:00:00Z", submittedLabel: "Oct 16", hasResume: true, hasHeadshot: false, evaluations: { submitted: 3, total: 4 } },
      ...extraApplicants,
    ]} /><HarnessReady />
  </main>;
}
