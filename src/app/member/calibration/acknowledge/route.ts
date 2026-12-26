import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { screeningRpc } from "@/lib/screening-rpc";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(request, 8 * 1024);
  if (response) return response;
  const roundId = typeof body.roundId === "string" ? body.roundId : "";
  const rubricId = typeof body.rubricId === "string" ? body.rubricId : "";
  if (!roundId || !rubricId || roundId.length > 200 || rubricId.length > 200) {
    return NextResponse.json({ error: "Round and rubric are required" }, { status: 400 });
  }
  const { data, error } = await screeningRpc<string>(await createClient(), "acknowledge_round_calibration", {
    target_round_id: roundId,
    target_rubric_id: rubricId,
  });
  if (error) return rpcErrorResponse(error, "Calibration acknowledgement could not be saved");
  return NextResponse.json({ acknowledgedAt: data });
}
