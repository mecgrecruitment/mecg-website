"use client";
// design-owner: client:MECG because this is the club's recruitment workspace under docs/DESIGN.md

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAction } from "@/lib/use-action";
import OperationNotice from "@/components/operation-notice";
import StatusPill from "@/components/status-pill";
import PacketAction from "./packet-action";
import { redactionCounts, redactionQueue, type BulkFailure } from "./screening-stage";

export type RedactionPacket = {
  id: string;
  code: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  applicantName?: string;
  content?: { responses?: Array<{ question?: string; answer?: string }> };
};

type ApproveAllResult = { approved: number; failed: BulkFailure[] };

// The list clips to its rounded corners, so the ring is drawn inward. `!` is
// needed because workspace.css sets an outward summary offset outside any layer.
const SUMMARY_FOCUS = "focus-visible:-outline-offset-2!";

// Exception-first approval. Bulk approval runs approve_screening_packets; the
// packets it could not approve stay pending, move to the top of the queue with
// the RPC's reason and open straight into the editor so they can be fixed and
// approved there. Keyboard focus stays on the button while the request runs
// (aria-disabled, not disabled), then moves to the first failed copy's editor,
// or to the result when everything passed.
export default function RedactionQueue({ cycleId, batchId, packets, approvedList }: {
  cycleId: string;
  batchId: string;
  packets: RedactionPacket[];
  approvedList?: ReactNode;
}) {
  const [result, setResult] = useState<ApproveAllResult | null>(null);
  const [edited, setEdited] = useState<ReadonlySet<string>>(() => new Set());
  const { pending, error, run } = useAction("/api/admin/screening");
  const listRef = useRef<HTMLOListElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const queue = redactionQueue(packets, result?.failed, edited);
  const counts = redactionCounts(queue);
  const pendingCount = packets.filter((packet) => packet.status === "PENDING").length;

  useEffect(() => {
    if (!result) return;
    const editor = result.failed.length ? listRef.current?.querySelector<HTMLElement>("[data-failed-editor] textarea") : null;
    (editor ?? resultRef.current)?.focus();
  }, [result]);

  async function approveAll() {
    if (pending || pendingCount === 0) return;
    setResult(null);
    setEdited(new Set());
    const response = await run({ cycleId, action: "APPROVE_ALL", batchId });
    if (response.ok) setResult((response.body as { data: ApproveAllResult }).data);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" aria-disabled={pending || undefined} disabled={!pending && pendingCount === 0} onClick={() => void approveAll()} className="button-primary disabled:opacity-50 aria-disabled:opacity-50">
          {pending ? "Approving…" : `Approve redactions (${pendingCount})`}
        </button>
        <p className="text-sm text-muted">Approves every pending copy that passes the identity check. Anything that fails stays here with the reason.</p>
      </div>
      {result && (
        <p ref={resultRef} tabIndex={-1} role="status" aria-live="polite" className={`rounded-xl px-4 py-3 text-sm outline-none ${result.failed.length ? "bg-mecg-orange/15 text-mecg-orange-ink" : "bg-success-wash text-success"}`}>
          Approved {result.approved}.{result.failed.length > 0 && ` ${result.failed.length} could not be approved and ${result.failed.length === 1 ? "is" : "are"} open at the top of the queue.`}
        </p>
      )}
      <OperationNotice kind="error">{error}</OperationNotice>
      {queue.length > 0 && (
        <section aria-labelledby="redaction-queue-title">
          <h3 id="redaction-queue-title" className="text-sm font-semibold text-mecg-navy">
            Needs a decision · {queue.length}
            <span className="ml-2 font-normal text-muted">
              {[counts.failed && `${counts.failed} failed`, counts.sentBack && `${counts.sentBack} sent back`, counts.pending && `${counts.pending} pending`].filter(Boolean).join(" \u00b7 ")}
            </span>
          </h3>
          <ol ref={listRef} className="mt-3 divide-y divide-line overflow-hidden rounded-xl bg-white inset-ring inset-ring-line">
            {queue.map(({ packet, failure, edited: wasEdited }) => {
              // Failed copies open on the editor itself; there is nothing else to do with them.
              const editing = Boolean(failure) || wasEdited;
              return (
                <li key={packet.id}>
                  <details open={editing} className="group">
                    <summary className={`flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-mecg-blue/5 [&::-webkit-details-marker]:hidden ${SUMMARY_FOCUS}`}>
                      <span className="font-mono text-xs text-mecg-navy">{packet.code}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-mecg-navy">{packet.applicantName ?? "Name withheld"}</span>
                      <StatusPill tone={failure || packet.status === "REJECTED" ? "orange" : "neutral"}>
                        {failure ? "Needs an edit" : wasEdited ? "Edited" : packet.status === "REJECTED" ? "Sent back" : "Pending"}
                      </StatusPill>
                      <svg viewBox="0 0 24 24" className="h-4 w-4 text-muted transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                      {failure && <span className="basis-full text-sm text-mecg-orange-ink">{failure}</span>}
                      {wasEdited && <span className="basis-full text-sm text-muted">Edited since the identity check. Approve it to run the check again.</span>}
                    </summary>
                    <div className="border-t border-line px-4 py-4" data-failed-editor={failure ? "" : undefined}>
                      {!editing && (
                        <div className="space-y-4">
                          {(packet.content?.responses ?? []).map((response, index) => (
                            <div key={`${packet.id}-${index}`}>
                              <h4 className="text-sm font-medium">{response.question}</h4>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{response.answer}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      <PacketAction
                        cycleId={cycleId}
                        packetId={packet.id}
                        status={packet.status}
                        responses={packet.content?.responses ?? []}
                        editing={editing}
                        onSaved={() => setEdited((current) => new Set(current).add(packet.id))}
                      />
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {approvedList}
    </div>
  );
}
