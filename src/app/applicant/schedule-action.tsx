"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ScheduleAction } from "./change";
import { CheckSavedChange, useApplicantChange } from "./use-applicant-change";

export default function ScheduleActionButton({ action, currentSlotId, nextSlotId, label, confirmationText }: { action: ScheduleAction; currentSlotId: string; nextSlotId?: string; label: string; confirmationText?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { save, pending, error, clearError, unknown } = useApplicantChange();
  const [saved, setSaved] = useState(false);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) headingRef.current?.focus();
  }, [confirming]);

  function keepCurrent() {
    setConfirming(false);
    clearError();
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  async function submit() {
    if (!await save({ path: "/applicant/schedule", data: { action, currentSlotId, nextSlotId } })) return;
    setSaved(true);
    router.refresh();
  }

  if (unknown) return <CheckSavedChange />;
  if (saved) return <p role="status">Schedule updated.</p>;
  if (!confirming) return <button ref={triggerRef} type="button" onClick={() => setConfirming(true)} className="button-secondary min-h-11 text-sm">{label}</button>;
  return (
    <div className="rounded-xl bg-white p-3 inset-ring inset-ring-line">
      <p ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-mecg-navy">{action.startsWith("CANCEL") ? "Cancel this booking?" : "Change to this time?"}</p>
      {confirmationText && <p className="mt-2 text-sm leading-6 text-muted">{confirmationText}</p>}
      <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={pending} onClick={() => void submit()} className="button-primary min-h-11 text-xs">{pending ? "Saving…" : action.startsWith("CANCEL") ? "Confirm cancellation" : "Confirm new time"}</button><button type="button" disabled={pending} onClick={keepCurrent} className="button-secondary min-h-11 text-xs">Keep current</button></div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
