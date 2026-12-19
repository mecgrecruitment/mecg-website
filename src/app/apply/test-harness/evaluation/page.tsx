import { notFound } from "next/navigation";
import EvaluationForm from "@/app/member/evaluation-form";
import TakeHomeSubmissionFiles from "@/app/review/take-home-submission-files";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";
export default async function EvaluationTestHarness({ searchParams }: { searchParams: Promise<{ submission?: string }> }) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const { submission } = await searchParams;
  const files = submission === "empty" ? [] : submission === "unavailable" ? null : [
    { document_id: "synthetic-file", file_name: `Synthetic-${"analysis-".repeat(12)}evidence` },
  ];
  return <main className="mx-auto max-w-3xl p-6"><h1 className="text-2xl font-semibold">Synthetic evaluation verification</h1>
  {submission && <TakeHomeSubmissionFiles assignmentId="synthetic-evaluation" files={files} />}
  <EvaluationForm assignmentId="synthetic-evaluation" minimumObservedCriteria={2} criteria={[
    { id: "analysis", name: "Analysis", description: "Use observed evidence.", weight: 50, required: true },
    { id: "clarity", name: "Clarity", description: "Communicate the recommendation.", weight: 50, required: true },
  ]} /><HarnessReady /></main>;
}
