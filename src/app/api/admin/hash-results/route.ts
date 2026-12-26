import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(req, 8 * 1024);
  if (response) return response;
  const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
  if (!applicationId) return NextResponse.json({ error: "Applicant is required" }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("apply_hash_result", { target_application_id: applicationId });
  if (error) {
    console.error("apply_hash_result failed", error);
    return rpcErrorResponse(error, "Result could not be applied", { verbose: true });
  }
  // The RPC recomputes the outcome under a lock, so the caller may get a different
  // one than its page showed. Read it back through the caller's own row access.
  const { data: decision, error: decisionError } = await supabase.from("decisions").select("outcome").eq("id", data).maybeSingle();
  if (decisionError) console.error("apply_hash_result outcome read failed", decisionError);
  return NextResponse.json({ id: data, outcome: decision?.outcome ?? null }, { status: 201 });
}
