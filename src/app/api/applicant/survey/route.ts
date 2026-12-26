import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(req, 8 * 1024);
  if (response) return response;
  const applicationId = typeof body.applicationId === "string" ? body.applicationId.trim() : "";
  const score = typeof body.score === "number" ? body.score : Number.NaN;
  const note = body.note == null ? null : typeof body.note === "string" ? body.note.trim() : undefined;
  if (!applicationId || applicationId.length > 128 || !Number.isInteger(score) || score < 1 || score > 5 || note === undefined || (note?.length ?? 0) > 2000) {
    return NextResponse.json({ error: "Invalid survey" }, { status: 400 });
  }
  if (!(await checkRateLimit(`applicant-survey:${user.id}`))) {
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_process_survey", { target_application_id: applicationId, score, survey_note: note ?? undefined });
  if (error) {
    console.error("submit_process_survey failed", error);
    return rpcErrorResponse(error, "Could not submit survey");
  }
  return NextResponse.json({ ok: true });
}
