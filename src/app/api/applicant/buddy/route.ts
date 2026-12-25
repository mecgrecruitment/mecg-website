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
  const slotId = typeof body.slotId === "string" ? body.slotId.trim() : "";
  if (!slotId || slotId.length > 100) return NextResponse.json({ error: "Invalid slot" }, { status: 400 });
  if (!(await checkRateLimit(`applicant-buddy:${user.id}`))) {
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("book_buddy_slot", { target_slot_id: slotId });
  if (error) {
    console.error("book_buddy_slot failed", error);
    return rpcErrorResponse(error, "Could not book buddy slot");
  }
  return NextResponse.json({ ok: true });
}
