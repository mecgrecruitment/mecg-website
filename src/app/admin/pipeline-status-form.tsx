"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isPipelineStatus } from "@/lib/workflow";
import { stageDestinations } from "./pipeline-kanban";
import { requestPipelineMove } from "./pipeline-move";
import OperationNotice from "@/components/operation-notice";
import { applicationStatusLabel } from "@/lib/labels";

export default function PipelineStatusForm({
  applicationId,
  cycleId,
  status,
  controlId,
  compact = false,
  disabled = false,
  canAdvance = true,
  nextHref,
}: {
  applicationId: string;
  cycleId: string;
  status: string;
  controlId?: string;
  compact?: boolean;
  disabled?: boolean;
  canAdvance?: boolean;
  /** When set, offers "Move and open next" so a reviewer can clear a queue in one pass. */
  nextHref?: string | null;
}) {
  const router = useRouter();
  const saving = useRef(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const destinations = stageDestinations(status, canAdvance);
  const busy = pending || disabled;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || saving.current || unconfirmed) return;
    const next = new FormData(event.currentTarget).get("status");
    if (typeof next !== "string" || !isPipelineStatus(next) || !isPipelineStatus(status) || !destinations.includes(next)) {
      setError("Pick a stage first.");
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const openNext = submitter instanceof HTMLButtonElement && submitter.value === "next";
    saving.current = true;
    setPending(true);
    setError("");
    setSuccess("");
    const result = await requestPipelineMove({ cycleId, applicationId, status: next, expectedStatus: status });
    setPending(false);
    if (result.kind !== "saved") {
      setError(result.message);
      setUnconfirmed(result.kind === "unknown");
      saving.current = false;
      return;
    }
    if (nextHref && openNext) {
      router.push(nextHref);
      return;
    }
    setSuccess(result.message);
    saving.current = false;
    router.refresh();
  }

  if (unconfirmed) return <div>
    <OperationNotice kind="error">{error}</OperationNotice>
    <button type="button" className="button-secondary mt-2 text-sm" onClick={() => window.location.reload()}>Reload saved stage</button>
  </div>;
  if (destinations.length === 0) return null;

  return (
    <form className="mt-1 flex w-full flex-col items-start gap-2" onSubmit={submit}>
      <div className={`pipeline-stage-fields grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 ${compact ? "" : nextHref ? "sm:w-auto sm:grid-cols-[12rem_auto_auto]" : "sm:w-auto sm:grid-cols-[10rem_auto]"}`}>
        <label className="sr-only" htmlFor={`status-${controlId ?? applicationId}`}>
          Application status
        </label>
        <select
          key={status}
          id={`status-${controlId ?? applicationId}`}
          name="status"
          aria-label="Application status"
          defaultValue={destinations.length === 1 ? destinations[0] : ""}
          required
          disabled={busy}
          className="select-control min-w-0 w-full text-xs"
        >
          {destinations.length > 1 && <option value="" disabled>Move to…</option>}
          {destinations.map((item) => (
            <option key={item} value={item}>{applicationStatusLabel(item)}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy}
          className="operation-control rounded-md px-3 text-xs font-semibold text-mecg-navy inset-ring inset-ring-line-strong hover:bg-mecg-blue/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Moving…" : "Move"}
        </button>
        {nextHref && (
          <button
            type="submit"
            value="next"
            disabled={busy}
            className="operation-control col-span-2 rounded-md bg-mecg-navy px-3 text-xs font-semibold text-white hover:bg-mecg-blue disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1"
          >
            Move and open next
          </button>
        )}
      </div>
      <OperationNotice kind="error">{error}</OperationNotice>
      <OperationNotice kind="success">{success}</OperationNotice>
    </form>
  );
}
