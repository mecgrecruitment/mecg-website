import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { REFERRAL_STATUSES } from "@/lib/labels";

export async function POST(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(req, 8 * 1024);
  if (response) return response;
  const referralId = typeof body.referralId === "string" ? body.referralId : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!referralId) return NextResponse.json({ error: "Referral is required" }, { status: 400 });
  if (!(REFERRAL_STATUSES as readonly string[]).includes(status)) return NextResponse.json({ error: "Invalid referral status" }, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_referral_status", {
    target_referral_id: referralId,
    next_status: status,
  });
  if (error) {
    console.error("set_referral_status failed", error);
    return rpcErrorResponse(error, "Referral could not be updated");
  }
  return NextResponse.json({ ok: true });
}
