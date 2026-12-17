"use client";

import { useEffect, useMemo, useState } from "react";
import { useAction } from "@/lib/use-action";
import OperationNotice from "@/components/operation-notice";

// `editing` shows the answer fields directly (a copy that failed the identity
// check has nothing else to do); otherwise they sit behind "Edit redacted answers".
export default function PacketAction({ cycleId, packetId, status, responses, editing = false, onSaved }: {
  cycleId: string;
  packetId: string;
  status: string;
  responses: Array<{ question?: string; answer?: string }>;
  editing?: boolean;
  onSaved?: () => void;
}) {
  const { pending, error, success, run, setError } = useAction("/api/admin/screening");
  const [answers, setAnswers] = useState(responses.map((response) => response.answer ?? ""));
  const dirty = useMemo(() => answers.some((answer, index) => answer !== (responses[index]?.answer ?? "")), [answers, responses]);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [dirty]);

  async function decide(approved: boolean) {
    if (dirty) {
      setError("Save or discard your edits before changing this application's review status.");
      return;
    }
    await run(
      { cycleId, action: "APPROVE_PACKET", packetId, approved },
      { successMessage: approved ? "Application approved for review." : "Application sent back for editing.", fallbackError: "Could not update this application" },
    );
  }
  async function saveRedaction() {
    const content = { responses: responses.map((response, index) => ({ question: response.question ?? "", answer: answers[index] ?? "" })) };
    const result = await run(
      { cycleId, action: "UPDATE_PACKET", packetId, content },
      { successMessage: "Edits saved. This application needs approving again.", fallbackError: "Could not save your edits" },
    );
    if (result.ok) onSaved?.();
  }
  const fields = (
    <div className="space-y-3">
      {responses.map((response, index) => (
        <label key={index} className="block text-xs font-medium">
          {response.question}
          <textarea
            value={answers[index]}
            onChange={(event) => setAnswers((current) => current.map((answer, answerIndex) => answerIndex === index ? event.target.value : answer))}
            className="mt-1 min-h-24 w-full rounded-xl bg-wash px-3 py-2 text-sm font-normal inset-ring inset-ring-line-strong outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_var(--color-mecg-orange)]"
          />
        </label>
      ))}
      {dirty && <p className="text-xs font-medium text-mecg-orange-ink">Unsaved redaction changes</p>}
      {/* aria-disabled keeps keyboard focus here through the save. */}
      <button type="button" aria-disabled={pending || !dirty} onClick={() => { if (!pending && dirty) void saveRedaction(); }} className="button-secondary aria-disabled:opacity-50">{pending ? "Saving…" : "Save redaction"}</button>
    </div>
  );
  return (
    <div className="mt-4 space-y-3">
      {editing ? fields : (
        <details className="group rounded-xl p-4 inset-ring inset-ring-line">
          <summary className="button-secondary w-fit cursor-pointer list-none text-sm [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
            Edit redacted answers
          </summary>
          <div className="mt-3">{fields}</div>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending || dirty || status === "APPROVED"} onClick={() => void decide(true)} className="button-primary">{pending ? "Working…" : "Approve for review"}</button>
        <button disabled={pending || dirty || status === "REJECTED"} onClick={() => void decide(false)} className="button-secondary">Reject for redaction</button>
      </div>
      <OperationNotice kind="error">{error}</OperationNotice>
      <OperationNotice kind="success">{success}</OperationNotice>
    </div>
  );
}
