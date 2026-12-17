"use client";
// design-owner: client:MECG because this is the club's recruitment workspace under docs/DESIGN.md

import { useState, type ReactNode } from "react";
import { useAction } from "@/lib/use-action";
import OperationNotice from "@/components/operation-notice";
import StatusPill from "@/components/status-pill";
import { formatEasternDateTime } from "@/lib/date-time";
import RedactionQueue, { type RedactionPacket } from "./redaction-queue";
import ScreeningDisclosure from "./screening-disclosure";
import { rankingVisibility, readerWorkload, resetConfirmation, screeningStage, type ReaderWorkloadRow } from "./screening-stage";

// Used only to preview a batch that does not exist yet; an existing batch
// carries its own reviewsPerApplication from the overview.
const READS_PER_APPLICATION = 3;
const MAX_READS_PER_READER = 100;

export type ScreeningBatchSummary = {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "FROZEN";
  releasedAt: string | null;
  approved: number;
  pending: number;
  rejected: number;
  assigned: number;
  submitted: number;
  // Packets the overview returned. Zero with assignments present means the viewer is a reader and packets are hidden.
  packets: number;
  reviewsPerApplication: number;
  reviewers: Array<{ id: string; name: string; capacity?: number; assigned: number; submitted: number }>;
  // Packet holders while review is open, empty when packets are hidden.
  packetHolders?: Array<{ code: string; assignments?: Array<{ reviewerId: string; status: string }> }>;
};

function perReader(reads: number, readers: number) {
  return readers ? Math.ceil(reads / readers) : 0;
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

// One numbered row of the setup stepper. Done steps get a check and muted
// text; only the active step renders its body unless `open` says otherwise.
function Step({ number, title, state, summary, open = state === "active", children }: {
  number: number;
  title: string;
  state: "done" | "active" | "todo";
  summary?: ReactNode;
  open?: boolean;
  children?: ReactNode;
}) {
  const badge = {
    done: "bg-mecg-navy text-white",
    active: "bg-mecg-orange text-mecg-navy",
    todo: "text-muted inset-ring inset-ring-line-strong",
  }[state];
  return (
    <li className={`grid gap-x-4 gap-y-2 py-5 sm:grid-cols-[2rem_minmax(0,1fr)] ${state === "todo" && !(open && children) ? "opacity-60" : ""}`}>
      <span aria-hidden="true" className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${badge}`}>
        {state === "done"
          ? <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4L19 7" /></svg>
          : number}
      </span>
      <div className="min-w-0">
        <h2 className={`text-lg font-semibold tracking-heading ${state === "active" ? "text-mecg-navy" : "text-muted"}`}>
          <span className="sr-only">Step {number}{state === "done" ? ", done" : ""}: </span>{title}
        </h2>
        {summary && <div className="mt-1 text-sm text-muted">{summary}</div>}
        {open && children && <div className="mt-4">{children}</div>}
      </div>
    </li>
  );
}

// Reader rows with labelled figures, so the list reflows on narrow screens
// instead of hiding counts in a wide table.
function ReaderRows({ rows, label, onReassign, pending }: {
  rows: ReaderWorkloadRow[];
  label: string;
  onReassign?: (row: ReaderWorkloadRow) => void;
  pending?: boolean;
}) {
  return (
    <ul aria-label={label} className="divide-y divide-line">
      {rows.map((row) => (
        <li key={row.id} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-mecg-navy">{row.name}</p>
            <p className="text-xs tabular-nums text-muted">
              {row.outstanding > 0 ? <span className="font-semibold text-mecg-orange-ink">{row.outstanding} left</span> : "All submitted"}
              {" \u00b7 "}{row.submitted} of {row.assigned} submitted
              {typeof row.capacity === "number" && <>{" \u00b7 "}<span className={row.overCapacity ? "font-semibold text-mecg-orange-ink" : undefined}>load {row.assigned} of {row.capacity}</span></>}
            </p>
          </div>
          <div className="h-1.5 w-full rounded-full bg-mecg-navy/10" role="progressbar" aria-valuemin={0} aria-valuemax={row.assigned} aria-valuenow={row.submitted} aria-label={`${row.name}: ${row.submitted} of ${row.assigned} submitted`}>
            <div className="h-1.5 rounded-full bg-mecg-navy" style={{ width: `${row.assigned ? Math.round((row.submitted / row.assigned) * 100) : 0}%` }} />
          </div>
          {onReassign && (
            <div className="sm:text-right">
              {row.canReassign
                ? <button type="button" disabled={pending} onClick={() => onReassign(row)} className="button-secondary whitespace-nowrap text-xs disabled:opacity-50">Reassign {plural(row.outstanding, "open read")}</button>
                : row.reassignNote && <p className="text-xs text-muted">{row.reassignNote}</p>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function ScreeningControls({
  cycleId,
  members,
  submittedCount,
  batch,
  queue = [],
  approvedList,
  lateCount = 0,
  packetsHidden = false,
  canRelease = false,
  cycleClosed = false,
  ranking,
  applications,
}: {
  cycleId: string;
  members: Array<{ id: string; name: string }>;
  submittedCount: number;
  batch?: ScreeningBatchSummary;
  // Packets the overview returned for approval, used only while the batch is a draft.
  queue?: RedactionPacket[];
  approvedList?: ReactNode;
  // Applications submitted after this batch was created; they are not in it.
  lateCount?: number;
  packetsHidden?: boolean;
  // Owner of this cycle. Only Owners can release; the button stays hidden for everyone else.
  canRelease?: boolean;
  // CLOSED or ARCHIVED cycle: the Recruitment Committee has no screening access.
  cycleClosed?: boolean;
  // Server-rendered internal ranking, present only when the overview returned results.
  ranking?: ReactNode;
  // Server-rendered table of every application in the batch.
  applications?: ReactNode;
}) {
  const [reviewerIds, setReviewerIds] = useState<string[]>([]);
  const { pending, error, success, setSuccess, run } = useAction("/api/admin/screening");

  async function act(payload: Record<string, unknown>, successMessage: string) {
    await run({ cycleId, ...payload }, { successMessage });
  }

  async function resetBatch() {
    if (!batch) return;
    if (!window.confirm(resetConfirmation(batch))) return;
    await act({ action: "RESET", batchId: batch.id }, "Batch deleted. Choose readers again.");
  }

  async function reassignReader(reviewer: ReaderWorkloadRow) {
    if (!batch) return;
    if (!window.confirm(`Move ${reviewer.name}'s ${plural(reviewer.outstanding, "unfinished application")} to other readers? ${reviewer.name} leaves this batch; their ${plural(reviewer.submitted, "submitted review")} stay.`)) return;
    const result = await run({ cycleId, action: "REASSIGN_READER", batchId: batch.id, reviewerId: reviewer.id });
    if (result.ok) setSuccess(`Moved ${(result.body as { data: { reassigned: number } }).data.reassigned} applications from ${reviewer.name}.`);
  }

  const stage = screeningStage(batch, packetsHidden);
  const hiddenDraft = batch?.status === "DRAFT" && packetsHidden;
  const readsPerApplication = batch?.reviewsPerApplication ?? READS_PER_APPLICATION;
  const audience = cycleClosed ? "Board" : "Board and Recruitment Committee";
  const visibility = rankingVisibility({ status: batch?.status, releasedAt: batch?.releasedAt, isOwner: canRelease });
  const unapproved = batch ? batch.pending + batch.rejected : 0;
  const readerCount = batch ? batch.reviewers.length : reviewerIds.length;
  const reviewsLeft = batch ? Math.max(0, batch.assigned - batch.submitted) : 0;
  // reset_screening_batch also reopens the cycle's application-screen round, so
  // it is not offered once the cycle is closed.
  const canReset = Boolean(batch) && !cycleClosed && (batch?.status === "DRAFT" || (batch?.status === "PUBLISHED" && batch.submitted === 0));
  const readsEach = perReader(READS_PER_APPLICATION * submittedCount, reviewerIds.length);
  const readersNeeded = Math.ceil((READS_PER_APPLICATION * submittedCount) / MAX_READS_PER_READER);
  const overCap = readsEach > MAX_READS_PER_READER;
  const workload = readerWorkload(batch?.reviewers ?? [], batch?.status, {
    reviewsPerApplication: batch?.reviewsPerApplication,
    totalAssigned: batch?.assigned,
    packets: packetsHidden ? undefined : batch?.packetHolders,
  });
  const notices = <div className="space-y-2"><OperationNotice kind="error">{error}</OperationNotice><OperationNotice kind="success">{success}</OperationNotice></div>;
  const lateNotice = lateCount > 0 && (
    <OperationNotice kind="info">
      {plural(lateCount, "application was", "applications were")} submitted after this batch was created and {lateCount === 1 ? "is" : "are"} not in it.{" "}
      {canReset
        ? `Start over to include ${lateCount === 1 ? "it" : "them"}.`
        : cycleClosed ? "This cycle is closed." : "They cannot join after reviews have been submitted."}
    </OperationNotice>
  );
  const startOver = canReset && <button type="button" disabled={pending} onClick={() => void resetBatch()} className="button-secondary text-xs disabled:opacity-50">Start over</button>;

  // Steps 1-3 as a record. During setup they are the work; once review opens
  // they move into a collapsed history so the stage's own work leads the page.
  const readerSummary = batch && <>{plural(batch.reviewers.length, "reader")}: {batch.reviewers.map((reviewer) => reviewer.name).join(", ")}</>;
  const approvalSummary = !batch ? undefined : packetsHidden ? "Hidden while you are a reader in this batch" : `${batch.approved} approved · ${batch.pending} pending · ${batch.rejected} sent back`;
  const assignmentSummary = batch && batch.status !== "DRAFT" ? `${batch.assigned} reads assigned to ${plural(readerCount, "reader")}` : undefined;

  if (stage === "REVIEW" || stage === "CLOSED") {
    const closed = stage === "CLOSED";
    const finishedReaders = workload.finished.length;
    return (
      <>
        <section aria-labelledby="screening-status" className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={closed ? "navy" : "orange"}>{closed ? "Review closed" : "Review open"}</StatusPill>
            {closed && (
              <StatusPill tone={visibility === "RELEASED" ? "navy" : "neutral"}>
                {visibility === "RELEASED" ? "Ranking released" : "Ranking not released"}
              </StatusPill>
            )}
          </div>
          <h2 id="screening-status" className="sr-only">{closed ? "Review closed" : "Review in progress"}</h2>
          <dl className="workspace-metrics">
            <div><dt>Reviews submitted</dt><dd>{batch!.submitted}<span className="text-base font-normal text-muted"> / {batch!.assigned}</span></dd></div>
            {(!closed || reviewsLeft > 0) && <div><dt>{closed ? "Reviews never submitted" : "Reviews left"}</dt><dd>{reviewsLeft}</dd></div>}
            <div><dt>Readers finished</dt><dd>{finishedReaders}<span className="text-base font-normal text-muted"> / {batch!.reviewers.length}</span></dd></div>
            {!packetsHidden && <div><dt>Applications</dt><dd>{batch!.packets}</dd></div>}
            {closed && <div><dt>Internal ranking</dt><dd>{visibility === "RELEASED" ? "Released" : "Owners only"}</dd></div>}
          </dl>
          {closed ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {visibility === "RELEASED"
                  ? <>Internal ranking released to {audience}{batch!.releasedAt ? ` on ${formatEasternDateTime(batch!.releasedAt)}` : ""}.</>
                  : visibility === "OWNER_PREVIEW"
                    ? `Closed, not released. You see the internal ranking because you are an Owner; ${audience} see it only after an Owner releases it.`
                    : `Closed, not released. Only Owners see the internal ranking until one of them releases it to ${audience}.`}
                {" "}Applicant outcomes are unchanged.
              </p>
              {visibility === "OWNER_PREVIEW" && (
                <button type="button" disabled={pending} onClick={() => void act({ action: "RELEASE", batchId: batch!.id }, `Internal ranking is visible to ${audience}. Applicant outcomes are unchanged.`)} className="button-primary disabled:opacity-50">
                  {pending ? `Releasing to ${audience}…` : `Release internal ranking to ${audience}`}
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={pending || reviewsLeft > 0} onClick={() => void act({ action: "FREEZE", batchId: batch!.id }, "Review closed. The internal ranking stays with Owners until an Owner releases it.")} className="button-primary disabled:opacity-50">
                Close review and rank
              </button>
              <p className="text-sm text-muted">
                {reviewsLeft > 0
                  ? `Waiting on ${plural(reviewsLeft, "review")} from ${plural(workload.unfinished.length, "reader")}.`
                  : "Every review is in. Closing locks reviews; the ranking stays with Owners until one releases it."}
              </p>
            </div>
          )}
          {notices}
          {lateNotice}
        </section>

        {closed && (
          visibility === "WITHHELD"
            ? <p className="rounded-xl bg-white px-4 py-3 text-sm text-muted inset-ring inset-ring-line">The internal ranking is not shown here until an Owner releases it.</p>
            : ranking
        )}

        {!closed && (
          <section aria-labelledby="remaining-work" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="remaining-work" className="text-xl font-semibold">Remaining work</h2>
              <p className="text-sm text-muted">Most open reads first</p>
            </div>
            {workload.unfinished.length > 0
              ? <div className="rounded-xl bg-white px-4 inset-ring inset-ring-line"><ReaderRows rows={workload.unfinished} label="Readers with open reads" onReassign={(row) => void reassignReader(row)} pending={pending} /></div>
              : <p className="rounded-xl bg-success-wash px-4 py-3 text-sm text-success">Every reader has submitted. Close the review to rank.</p>}
            {finishedReaders > 0 && (
              <ScreeningDisclosure title="Finished readers" meta={`${finishedReaders} of ${batch!.reviewers.length}`}>
                <ReaderRows rows={workload.finished} label="Finished readers" />
              </ScreeningDisclosure>
            )}
          </section>
        )}

        <div className="space-y-3">
          {closed && (
            <ScreeningDisclosure title="Readers" meta={`${batch!.reviewers.length} readers · ${batch!.submitted} of ${batch!.assigned} reviews`}>
              <ReaderRows rows={[...workload.unfinished, ...workload.finished]} label="Reader workload" />
            </ScreeningDisclosure>
          )}
          {applications}
          <ScreeningDisclosure title="Setup history" meta="Readers, approvals, assignment">
            <ol className="divide-y divide-line">
              <Step number={1} title="Choose readers" state="done" summary={readerSummary} />
              <Step number={2} title="Approve redactions" state="done" summary={approvalSummary} />
              <Step number={3} title="Assign readers and open review" state="done" summary={assignmentSummary} />
            </ol>
            {startOver && <div className="mt-2 flex items-center gap-3">{startOver}<span className="text-xs text-muted">Available until the first review is submitted.</span></div>}
          </ScreeningDisclosure>
        </div>
      </>
    );
  }

  // Setup: choose readers, approve redactions, assign. The stepper is the work.
  const step1State = batch ? "done" : "active";
  const step2State = !batch ? "todo" : stage === "APPROVE" ? "active" : "done";
  const step3State = stage === "ASSIGN" ? "active" : "todo";
  const readsNeeded = batch ? batch.approved * readsPerApplication : 0;
  const capacityKnown = Boolean(batch?.reviewers.length) && batch!.reviewers.every((reviewer) => typeof reviewer.capacity === "number");
  const totalCapacity = capacityKnown ? batch!.reviewers.reduce((sum, reviewer) => sum + (reviewer.capacity ?? 0), 0) : null;
  // Approval counts are unknown when packets are hidden, so no read totals.
  const capacityShort = !hiddenDraft && totalCapacity !== null && totalCapacity < readsNeeded;
  const tooFewReaders = Boolean(batch) && readerCount < readsPerApplication;

  return (
    <>
    <ol className="divide-y divide-line rounded-xl px-5 inset-ring inset-ring-line sm:px-6">
      <Step
        number={1}
        title="Choose readers"
        state={step1State}
        summary={batch ? <>{readerSummary}{startOver && <span className="ml-3">{startOver}</span>}</> : undefined}
      >
        <p className="text-sm text-muted">Recruitment Committee, Board, and Owner members can read. Panel members are excluded because they approve decisions. Pick everyone who will read; each application goes to three of them at random, conflicts excluded.</p>
        {members.length === 0 && (
          <p className="mt-4 rounded-xl bg-mecg-orange/15 px-4 py-3 text-sm text-mecg-orange-ink">
            No eligible readers are available. Add Recruitment Committee, Board, or Owner members before creating the review batch.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setReviewerIds(members.map((member) => member.id))} className="button-secondary text-sm">Select all {members.length}</button>
          <button type="button" onClick={() => setReviewerIds([])} disabled={reviewerIds.length === 0} className="button-secondary text-sm">Clear</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {members.map((member) => {
            const checked = reviewerIds.includes(member.id);
            return (
              <label
                key={member.id}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-mecg-navy ${
                  checked
                    ? "bg-mecg-orange/15 text-mecg-orange-ink inset-ring inset-ring-mecg-orange-ink/30"
                    : "text-muted inset-ring inset-ring-line-strong hover:bg-mecg-blue/10"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => setReviewerIds((current) => event.target.checked ? [...current, member.id] : current.filter((id) => id !== member.id))}
                  className="sr-only"
                />
                {member.name}
              </label>
            );
          })}
        </div>
        <p className="mt-4 text-sm tabular-nums text-muted" aria-live="polite">
          {reviewerIds.length} readers · {READS_PER_APPLICATION} reads per application · about {readsEach} reads each · capacity {MAX_READS_PER_READER} each
        </p>
        <button type="button" disabled={pending || reviewerIds.length < READS_PER_APPLICATION || overCap} onClick={() => void act({ action: "CREATE", reviewerIds }, "Review batch created. Approve the redactions next.")} className="button-primary mt-4 disabled:opacity-50">
          Create review batch with {reviewerIds.length} readers
        </button>
        {reviewerIds.length < READS_PER_APPLICATION && <p className="mt-2 text-xs text-muted">Pick at least three readers.</p>}
        {overCap && <p className="mt-2 text-xs text-mecg-orange-ink">Each reader is capped at {MAX_READS_PER_READER} applications; pick at least {readersNeeded} readers.</p>}
        {step1State === "active" && <div className="mt-4">{notices}</div>}
      </Step>

      <Step
        number={2}
        title="Approve redactions"
        state={step2State}
        open={batch?.status === "DRAFT"}
        summary={approvalSummary}
      >
        {batch && (
          <div className="space-y-4">
            {lateNotice}
            {packetsHidden
              ? <p className="rounded-xl bg-white px-4 py-3 text-sm text-muted inset-ring inset-ring-line">Applications are withheld from you because you are a reader in this batch. Another administrator approves the redactions.</p>
              : <RedactionQueue cycleId={cycleId} batchId={batch.id} packets={queue} approvedList={approvedList} />}
            {step2State === "active" && !hiddenDraft && notices}
          </div>
        )}
      </Step>

      <Step
        number={3}
        title="Assign readers and open review"
        state={step3State}
        open={step3State === "active" || hiddenDraft}
      >
        {batch && hiddenDraft && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Applications are hidden from you, so this page cannot show whether every copy is approved. Opening review is refused until another administrator has approved them all.
            </p>
            <button type="button" disabled={pending || tooFewReaders} onClick={() => void act({ action: "DISTRIBUTE", batchId: batch.id }, "Readers assigned. Review is open.")} className="button-secondary disabled:opacity-50">
              Assign readers and open review
            </button>
            {tooFewReaders && <p className="text-xs text-mecg-orange-ink">Each application needs {readsPerApplication} readers; this batch has {readerCount}.{canReset && " Start over with more readers."}</p>}
            {notices}
          </div>
        )}
        {batch && !hiddenDraft && (
          <div className="space-y-3">
            <p className="text-sm tabular-nums text-muted">
              {batch.approved} applications × {readsPerApplication} = {readsNeeded} reads across {plural(readerCount, "reader")}, about {perReader(readsNeeded, readerCount)} each
              {totalCapacity !== null && <> · capacity {totalCapacity} reads</>}
            </p>
            <button type="button" disabled={pending || unapproved > 0 || tooFewReaders || capacityShort} onClick={() => void act({ action: "DISTRIBUTE", batchId: batch.id }, "Readers assigned. Review is open.")} className="button-primary disabled:opacity-50">
              Assign readers and open review
            </button>
            {(unapproved > 0 || tooFewReaders || capacityShort) && (
              <ul className="space-y-1 text-xs text-mecg-orange-ink">
                {unapproved > 0 && <li>{plural(unapproved, "application")} still {unapproved === 1 ? "needs" : "need"} approving in step 2.</li>}
                {tooFewReaders && <li>Each application needs {readsPerApplication} readers; this batch has {readerCount}.{canReset && " Start over with more readers."}</li>}
                {capacityShort && <li>Readers can take {totalCapacity} reads in total; {readsNeeded} are needed.{canReset && " Start over with more readers."}</li>}
              </ul>
            )}
            {step3State === "active" && notices}
          </div>
        )}
      </Step>

      <Step number={4} title="Track and close review" state="todo" summary="Opens once readers are assigned." />
    </ol>
    {applications}
    </>
  );
}
