import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(req, 4 * 1024);
  if (response) return response;
  const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const supabase = await createClient();
  const { error } = await supabase.rpc("declare_conflict", { target_application_id: applicationId, conflict_reason: reason });
  if (error) {
    console.error("declare_conflict failed", error);
    return rpcErrorResponse(error);
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
