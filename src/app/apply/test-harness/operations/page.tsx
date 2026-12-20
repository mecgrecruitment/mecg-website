import { notFound } from "next/navigation";
import QuestionEditor from "@/app/admin/settings/question-editor";
import CycleWindowForm from "@/app/admin/settings/cycle-window-form";
import { RoundControls } from "@/app/admin/rush-controls";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";

export default async function OperationsTestHarnessPage({ searchParams }: { searchParams: Promise<{ manage?: string; settings?: string }> }) {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  const { manage, settings } = await searchParams;
  if (settings === "review") return <main className="workspace-private mx-auto max-w-3xl p-4">
    <h1>Synthetic cycle settings</h1>
    <CycleWindowForm cycleId="synthetic-cycle" cycleStatus="DRAFT" opensAt="2027-01-04T10:00:00Z"
      closesAt="2027-01-08T10:00:00Z" revision={"a".repeat(64)} />
    <QuestionEditor cycleId="synthetic-cycle" locked={false} revision={"b".repeat(64)}
      initial={[{ key: "case", prompt: "Tell us about your project", inputType: "long_text", required: true, options: [], maxWords: 100 }]} />
    <HarnessReady />
  </main>;
  return <main className="min-h-dvh bg-paper p-4 text-mecg-navy sm:p-8">
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-semibold">Synthetic operator verification</h1>
      <p className="mb-6 text-sm text-muted">Local harness only. Counts and actions use intercepted synthetic HTTP responses; no real round is changed.</p>
      <RoundControls canManageStatus={manage !== "no"} cycleId="synthetic-operator-cycle" rounds={[{ id: "synthetic-group-case", label: "Group Case", status: "ACTIVE" }]} memberAccounts={[]} applications={[]} assignments={[]} assignable={false} />
      <HarnessReady />
    </div>
  </main>;
}
