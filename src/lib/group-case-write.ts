import { isGroupCaseQuality, isGroupCaseScores, type GroupCaseApplicant, type GroupCaseQuality, type GroupCaseScores } from "./group-case-roster";
import { parseOffsetDateTime } from "./date-time";
import { isRecord } from "./guards";
import { isRevision } from "./revision";

export type GroupCaseWriteRequest = { roundId: string; applicationId: string; scores: GroupCaseScores; note: string; expectedRevision: string | null; mutationId: string };
export type GroupCaseWriteSnapshot = Pick<GroupCaseApplicant, "applicationId" | "scores" | "note" | "savedAt" | "quality"> & { revision: string | null };
export type GroupCaseWriteResult =
  | ({ kind: "saved"; revision: string; mutationId: string; savedAt: string; quality: GroupCaseQuality } & GroupCaseWriteSnapshot)
  | { kind: "conflict"; snapshot: GroupCaseWriteSnapshot };
export function parseGroupCaseWriteRequest(value: unknown): GroupCaseWriteRequest | null {
  if (!isRecord(value)) return null;
  const { roundId, applicationId, scores, note, expectedRevision, mutationId } = value;
  if (typeof roundId !== "string" || !roundId || roundId.length > 200 || typeof applicationId !== "string" || !applicationId || applicationId.length > 200
    || !isGroupCaseScores(scores) || Object.keys(scores).length < 1 || Object.keys(scores).length > 20 || Object.keys(scores).some((key) => !key || key.length > 200)
    || typeof note !== "string" || note.length > 4000 || !(expectedRevision === null || isRevision(expectedRevision)) || !isRevision(mutationId)) return null;
  return { roundId, applicationId, scores, note, expectedRevision, mutationId };
}
function snapshot(value: unknown): GroupCaseWriteSnapshot | null {
  if (!isRecord(value)) return null;
  const { applicationId, scores, note, savedAt, quality, revision } = value;
  if (typeof applicationId !== "string" || !applicationId || !isGroupCaseScores(scores) || typeof note !== "string"
    || !(savedAt === null || (typeof savedAt === "string" && parseOffsetDateTime(savedAt)))
    || !(revision === null || isRevision(revision)) || !(quality === null || isGroupCaseQuality(quality))) return null;
  return { applicationId, scores, note, savedAt, quality, revision };
}
export function parseGroupCaseWriteResult(value: unknown): GroupCaseWriteResult | null {
  if (!isRecord(value)) return null;
  if (value.kind === "conflict") {
    const current = snapshot(value.snapshot);
    return current ? { kind: "conflict", snapshot: current } : null;
  }
  const current = snapshot(value);
  if (value.kind !== "saved" || !current || !current.revision || !current.savedAt || !current.quality || !isRevision(value.mutationId)) return null;
  return { ...current, kind: "saved", revision: current.revision, savedAt: current.savedAt, quality: current.quality, mutationId: value.mutationId };
}
