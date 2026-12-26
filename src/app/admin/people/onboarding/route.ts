import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { ONBOARDING_LABELS, onboardingRpc } from "@/app/applicant/onboarding-data";

export async function POST(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body } = await readJsonObject(request, 8 * 1024);
  if (!body) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const cycleId = typeof body.cycleId === "string" ? body.cycleId : "";
  if (!user.memberships.some((membership) => membership.active && membership.cycleId === cycleId && ["BOARD", "OWNER"].includes(membership.role))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
  const itemKey = typeof body.itemKey === "string" ? body.itemKey : "";
  if (!applicationId || !Object.hasOwn(ONBOARDING_LABELS, itemKey)) return NextResponse.json({ error: "Invalid onboarding update" }, { status: 400 });
  const client = await createClient();
  const result = body.action === "SET_OWNER" && typeof body.value === "string"
    ? await onboardingRpc<boolean>(client, "set_member_onboarding_owner", { target_application_id: applicationId, target_item_key: itemKey, target_owner_id: body.value || null })
    : body.action === "SET_COMPLETION" && typeof body.value === "boolean"
      ? await onboardingRpc<boolean>(client, "set_member_onboarding_completion", { target_application_id: applicationId, target_item_key: itemKey, complete: body.value })
      : null;
  if (!result) return NextResponse.json({ error: "Invalid onboarding action" }, { status: 400 });
  if (result.error) {
    console.error("member onboarding update failed", result.error);
    return rpcErrorResponse(result.error, "Could not update onboarding");
  }
  return NextResponse.json({ ok: true });
}
