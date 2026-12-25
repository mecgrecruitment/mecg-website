import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { verifiedSession } from "@/lib/identity/clerk-server";
import { createClient } from "@/lib/supabase/server";
import { screeningRpc } from "@/lib/screening-rpc";
import { isEvaluationDraftRevision, parseEvaluationDraftWriteResult } from "@/lib/evaluation-draft-write";
import { MAX_RATINGS } from "../evaluation-draft-payload";
import { MAX_NOTE_LENGTH } from "@/lib/evaluation-limits";

// Mirrors what submit_evaluation enforces: a 1-5 score or an explicit null per criterion, notes capped.
function parseRatings(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_RATINGS) return null;
  const ratings: Array<{ criterionId: string; score: number | null; note: string }> = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const { criterionId, score, note } = entry as Record<string, unknown>;
    if (typeof criterionId !== "string" || !criterionId || criterionId.length > 200) return null;
    if (score !== null && (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > 5)) return null;
    if (note != null && (typeof note !== "string" || note.length > MAX_NOTE_LENGTH)) return null;
    ratings.push({ criterionId, score, note: typeof note === "string" ? note : "" });
  }
  if (new Set(ratings.map((rating) => rating.criterionId)).size !== ratings.length) return null;
  return ratings;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ assignmentId: string }> }) {
  if (!(await verifiedSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { assignmentId } = await params;
  const { body, response } = await readJsonObject(req, 128 * 1024);
  if (response) return response;
  const ratings = parseRatings(body.ratings);
  if (!ratings) return NextResponse.json({ error: "Every criterion needs a score from 1 to 5, or an explicit skip" }, { status: 400 });
  if (!(body.expectedDraftRevision === null || isEvaluationDraftRevision(body.expectedDraftRevision))) return NextResponse.json({ error: "Confirm your saved draft before submitting." }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await screeningRpc<unknown>(supabase, "submit_evaluation_v2", {
    target_assignment_id: assignmentId,
    submitted_ratings: ratings,
    submitted_evidence: typeof body.evidence === "string" ? body.evidence : "",
    expected_draft_revision: body.expectedDraftRevision,
  });
  if (error) {
    console.error("submit_evaluation_v2 failed", { code: error.code ?? "unknown" });
    return rpcErrorResponse(error);
  }
  const conflict = parseEvaluationDraftWriteResult(data);
  if (conflict?.kind === "conflict" && conflict.snapshot.assignmentId === assignmentId) return NextResponse.json(conflict, { status: 409 });
  if (!data || typeof data !== "object" || !("kind" in data) || data.kind !== "submitted" || !("assignmentId" in data) || data.assignmentId !== assignmentId || !("evaluationId" in data) || typeof data.evaluationId !== "string" || !data.evaluationId.trim() || !("score" in data) || typeof data.score !== "number" || !Number.isFinite(data.score)) return NextResponse.json({ error: "Submission could not be confirmed. Check My work before retrying." }, { status: 503 });
  return NextResponse.json({ assignmentId, id: data.evaluationId, score: data.score }, { status: 201 });
}
