// Pure derivations for the Application review page. Every value here comes
// from the screening_admin_overview RPC; nothing widens what the RPC returned.

export type ScreeningBatchStatus = "DRAFT" | "PUBLISHED" | "FROZEN";

export type ScreeningStage = "CHOOSE_READERS" | "APPROVE" | "ASSIGN" | "REVIEW" | "CLOSED";

// A draft whose packets are withheld from this viewer has unknown approval
// counts (all zero here), so it stays at approval instead of looking ready.
export function screeningStage(batch?: { status: ScreeningBatchStatus; pending: number; rejected: number }, packetsHidden = false): ScreeningStage {
  if (!batch) return "CHOOSE_READERS";
  if (batch.status === "FROZEN") return "CLOSED";
  if (batch.status === "PUBLISHED") return "REVIEW";
  if (packetsHidden) return "APPROVE";
  return batch.pending + batch.rejected > 0 ? "APPROVE" : "ASSIGN";
}

// screening_admin_overview returns no packets to anyone enrolled as an active
// reader in the batch (screening_reviewers.active, matched on the profile id
// that rush.actor_id() returns). Those readers are exactly overview.reviewers,
// so the viewer's id decides it, in drafts too, where nobody has assignments
// yet. Zero packets with assignments present is kept as a second signal for
// any other suppression; an empty draft with no assignments stays visible.
export function screeningPacketsHidden({ viewerId, reviewers, packetCount, assigned }: {
  viewerId: string;
  reviewers: Array<{ id: string }>;
  packetCount: number;
  assigned: number;
}) {
  if (reviewers.some((reader) => reader.id === viewerId)) return true;
  return packetCount === 0 && assigned > 0;
}

// Closing the review and releasing the internal ranking are separate facts.
// The RPC returns results only to Owners until release, then to every
// screening administrator. This mirrors that rule for copy; it never decides
// what data is shown, the RPC payload does.
export type RankingVisibility = "NOT_CLOSED" | "OWNER_PREVIEW" | "RELEASED" | "WITHHELD";

export function rankingVisibility({ status, releasedAt, isOwner }: { status?: ScreeningBatchStatus; releasedAt?: string | null; isOwner: boolean }): RankingVisibility {
  if (status !== "FROZEN") return "NOT_CLOSED";
  if (releasedAt) return "RELEASED";
  return isOwner ? "OWNER_PREVIEW" : "WITHHELD";
}

export type ReaderLoad = { id: string; name: string; capacity?: number; assigned: number; submitted: number };

export type ReaderWorkloadRow = ReaderLoad & {
  outstanding: number;
  overCapacity: boolean;
  canReassign: boolean;
  reassignNote: string | null;
};

type PacketAssignments = { code: string; assignments?: Array<{ reviewerId: string; status: string }> };

function listCodes(codes: string[]) {
  return codes.length === 1 ? codes[0] : `${codes[0]} and ${codes.length - 1} more`;
}

// Reassignment is all-or-nothing in reassign_screening_reader: each open read
// goes to an active reader who has never held that packet (any status, RECUSED
// included), has no conflict and is under capacity. The row offers it unless
// the call is certain to fail, and then says why. Conflicts and eligibility are
// still checked by the RPC.
//
// Certain failures, from what the overview returned:
// - no other reader, or the others' spare capacity is below the open reads;
// - with packet assignments visible: an open packet every other reader holds;
// - with packets hidden: when every non-recused assignment belongs to an active
//   reader (sum of reader loads equals the batch total), each packet's
//   reviewsPerApplication holders are all active readers, so a batch with no
//   more active readers than that has nobody left for any packet. Recusal and
//   reassignment both replace the read, so packets keep that many holders.
export function readerWorkload(readers: ReaderLoad[], status?: ScreeningBatchStatus, context: {
  reviewsPerApplication?: number;
  totalAssigned?: number;
  packets?: PacketAssignments[];
} = {}) {
  const spare = (reader: ReaderLoad) => (typeof reader.capacity === "number" ? Math.max(0, reader.capacity - reader.assigned) : Number.POSITIVE_INFINITY);
  const packets = context.packets?.length && context.packets.every((packet) => Array.isArray(packet.assignments)) ? context.packets : null;
  const loadsComplete = typeof context.totalAssigned === "number" && readers.reduce((sum, reader) => sum + reader.assigned, 0) === context.totalAssigned;
  const rows: ReaderWorkloadRow[] = readers.map((reader) => {
    const outstanding = Math.max(0, reader.assigned - reader.submitted);
    const others = readers.filter((other) => other.id !== reader.id);
    const room = others.reduce((sum, other) => sum + spare(other), 0);
    let reassignNote: string | null = null;
    if (status === "PUBLISHED" && outstanding > 0) {
      if (others.length === 0) reassignNote = "No other reader in this batch";
      else if (packets) {
        const blocked = packets
          .filter((packet) => packet.assignments!.some((item) => item.reviewerId === reader.id && item.status === "ASSIGNED"))
          .filter((packet) => others.every((other) => spare(other) === 0 || packet.assignments!.some((item) => item.reviewerId === other.id)))
          .map((packet) => packet.code);
        if (blocked.length) reassignNote = `Every other reader with room already has ${listCodes(blocked)}`;
      } else if (loadsComplete && context.reviewsPerApplication && others.length < context.reviewsPerApplication) {
        reassignNote = "Every other reader already has these applications";
      }
      if (!reassignNote && room < outstanding) reassignNote = `Other readers have room for ${room} more`;
    }
    return {
      ...reader,
      outstanding,
      overCapacity: typeof reader.capacity === "number" && reader.assigned > reader.capacity,
      canReassign: status === "PUBLISHED" && outstanding > 0 && reassignNote === null,
      reassignNote,
    };
  });
  const unfinished = rows.filter((row) => row.outstanding > 0)
    .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
  const finished = rows.filter((row) => row.outstanding === 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { unfinished, finished };
}

const RECOMMENDATION_ORDER = ["ADVANCE", "HOLD", "DECLINE"];
const RECOMMENDATION_LABEL: Record<string, string> = { ADVANCE: "Advance", HOLD: "Hold", DECLINE: "Decline" };

export function recommendationLabel(recommendation: string) {
  return RECOMMENDATION_LABEL[recommendation] ?? recommendation.charAt(0) + recommendation.slice(1).toLowerCase();
}

// "2 Advance · 1 Hold", always in Advance, Hold, Decline order.
export function recommendationSummary(counts: Record<string, number>) {
  const keys = Object.keys(counts).sort((a, b) => {
    const ai = RECOMMENDATION_ORDER.indexOf(a);
    const bi = RECOMMENDATION_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b);
  });
  return keys.filter((key) => counts[key] > 0).map((key) => `${counts[key]} ${recommendationLabel(key)}`).join(" \u00b7 ");
}

// reset_screening_batch deletes the batch; assignments cascade, and so do the
// review drafts readers saved against them. It refuses once any review exists.
export function resetConfirmation(batch: { status: ScreeningBatchStatus; assigned: number }) {
  const loss = batch.status === "PUBLISHED"
    ? `Review is open: the ${batch.assigned} assigned ${batch.assigned === 1 ? "read" : "reads"} and any review drafts readers have saved are deleted, and readers lose access. Readers and approvals are discarded too.`
    : "Readers and redaction approvals are discarded.";
  return `Delete this review batch and start again? ${loss} No reviews have been submitted. This cannot be undone.`;
}

// Applications submitted after the batch was created are not in it. Hidden
// packets (the viewer is a reader) make the batch size unknown, so say nothing.
export function lateSubmissionCount({ submittedCount, packetCount, packetsHidden }: { submittedCount: number; packetCount: number; packetsHidden: boolean }) {
  if (packetsHidden) return 0;
  return Math.max(0, submittedCount - packetCount);
}

export type QueuePacket = { id: string; code: string; status: "PENDING" | "APPROVED" | "REJECTED" };
export type BulkFailure = { packetId: string; code: string; reason: string };

// Exceptions first: packets the last bulk approval could not approve, then
// packets sent back for editing, then everything still pending. A failure
// only describes a packet that is still PENDING with the content the check
// saw; once its copy is saved again (`edited`) the reason is stale, so it reads
// as pending and keeps its place at the top instead of jumping under the cursor.
export function redactionQueue<T extends QueuePacket>(packets: T[], failures: BulkFailure[] = [], edited: ReadonlySet<string> = new Set()) {
  const failed = new Map(failures.map((failure) => [failure.packetId, failure.reason]));
  const flagged = (packet: T) => packet.status === "PENDING" && failed.has(packet.id);
  const weight = (packet: T) => (flagged(packet) ? 0 : packet.status === "REJECTED" ? 1 : 2);
  return packets
    .filter((packet) => packet.status !== "APPROVED")
    .map((packet) => ({
      packet,
      failure: flagged(packet) && !edited.has(packet.id) ? failed.get(packet.id) ?? null : null,
      edited: flagged(packet) && edited.has(packet.id),
    }))
    .sort((a, b) => weight(a.packet) - weight(b.packet) || a.packet.code.localeCompare(b.packet.code));
}

// Disjoint counts for the queue heading: a failed copy is not also pending.
export function redactionCounts(queue: Array<{ packet: QueuePacket; failure: string | null }>) {
  const failed = queue.filter((item) => item.failure).length;
  const sentBack = queue.filter((item) => item.packet.status === "REJECTED").length;
  return { failed, sentBack, pending: queue.length - failed - sentBack };
}
