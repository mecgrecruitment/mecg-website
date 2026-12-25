import { NextRequest, NextResponse } from "next/server";
import { mapRpcErrorVerbose, readJsonBody } from "@/lib/api-route";
import { HASH_STAGES, type HashStage } from "@/lib/hash-tally";
import { verifiedSession } from "@/lib/identity/clerk-server";
import { createClient } from "@/lib/supabase/server";

const HASH_VOTES = new Set(["YES", "NO", "UNSURE"]);

export async function POST(req: NextRequest) {
  if (!(await verifiedSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsedBody = await readJsonBody(req, 8 * 1024);
  if (parsedBody.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  if (parsedBody.error || !parsedBody.data || typeof parsedBody.data !== "object" || Array.isArray(parsedBody.data)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = parsedBody.data as Record<string, unknown>;
  const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
  const cycleId = typeof body.cycleId === "string" ? body.cycleId : "";
  const stage = typeof body.stage === "string" ? body.stage : "";
  const vote = body.vote === null ? null : typeof body.vote === "string" ? body.vote : "";
  const note = typeof body.note === "string" ? body.note : "";
  if (!applicationId || !cycleId || (stage !== "FINAL" && !HASH_STAGES.includes(stage as HashStage))) {
    return NextResponse.json({ error: "An applicant and current Hash ballot are required" }, { status: 400 });
  }
  if (vote !== null && !HASH_VOTES.has(vote)) return NextResponse.json({ error: "Vote must be YES, NO, or UNSURE" }, { status: 400 });
  if (note.length > 1000) return NextResponse.json({ error: "Note must be 1000 characters or fewer" }, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("cast_hash_vote", {
    expected_cycle_id: cycleId,
    expected_stage: stage,
    target_application_id: applicationId,
    vote_value: vote,
    vote_note: note,
  });
  if (error) {
    console.error("cast_hash_vote failed", error);
    const { body: errorBody, status } = mapRpcErrorVerbose(error, "Vote could not be saved");
    return NextResponse.json(errorBody, { status });
  }
  return NextResponse.json({ ok: true });
}
