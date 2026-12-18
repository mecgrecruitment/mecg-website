import { notFound } from "next/navigation";
import DecisionForm, { ApprovalButton, ReleaseButton } from "@/app/admin/decision-form";
import { OfferButtons } from "@/app/applicant/actions";
import HarnessReady from "../harness-ready";

export const dynamic = "force-dynamic";
// The decision, approval, release and offer controls on one page, so the browser tests can
// drive each against a faked /api/cmd and check the key, the request and what they say.
export default function DecisionCommandsHarness() {
  if (process.env.PLAYWRIGHT_APPLICATION_HARNESS !== "1" || process.env.E2E_LOCAL_HTTP !== "1") notFound();
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-8 p-6">
      <h1 className="text-xl font-semibold">Synthetic decision command verification</h1>
      <section aria-label="Record"><DecisionForm applicationId="synthetic-app" /></section>
      <section aria-label="Approve"><ApprovalButton decisionId="synthetic-decision" status="APPROVED" /></section>
      <section aria-label="Release"><ReleaseButton decisionId="synthetic-decision" /></section>
      <section aria-label="Offer"><OfferButtons applicationId="synthetic-offer" initialResponse={null} /></section>
      <HarnessReady />
    </main>
  );
}
