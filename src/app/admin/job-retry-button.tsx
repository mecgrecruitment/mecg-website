"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/workspace/confirm-dialog";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";

// Posts the job.retry command. One Idempotency-Key per retry intent: pressing
// Retry again after an unconfirmed response replays the first result.
export default function JobRetryButton({ jobId, label }: { jobId: string; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const key = useRef<string | null>(null);

  async function retry() {
    setPending(true);
    setError(null);
    try {
      const { response, body } = await fetchJsonWithTimeout("/api/cmd/job.retry", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": (key.current ??= crypto.randomUUID()) },
        body: JSON.stringify({ jobId }),
      }, 15_000, authorizedFetch);
      if (!response.ok) {
        const message = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Could not retry this job.";
        setError(message);
        if (response.status !== 502 && response.status !== 503 && response.status !== 504) key.current = null;
        return;
      }
      setQueued(true);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Could not confirm the retry. Check again before retrying; the same request is safe to repeat.");
    } finally {
      setPending(false);
    }
  }

  if (queued) return <span role="status" className="text-xs font-semibold text-success">Queued again</span>;
  return (
    <>
      <button type="button" className="button-secondary text-xs" onClick={() => setOpen(true)}>Retry</button>
      <ConfirmDialog
        open={open}
        title="Retry this job?"
        confirmLabel="Retry job"
        pending={pending}
        error={error}
        onConfirm={() => void retry()}
        onCancel={() => { if (!pending) setOpen(false); }}
      >
        {label} goes back in the queue with three more attempts and runs on the next drain. The same email is never sent twice: the provider rejects a repeat of an accepted message.
      </ConfirmDialog>
    </>
  );
}
