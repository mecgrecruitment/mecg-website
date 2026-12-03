import { NextRequest, NextResponse } from "next/server";
import { mapRpcError, readJsonBody } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const STATUSES = new Set(["NEW", "MATCHED", "DONE", "DECLINED"]);

// Board moves a coffee chat request along. set_coffee_chat_status checks the role in the request's cycle.
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = await readJsonBody(req, 4 * 1024);
  const body = (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {}) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id : "";
  const status = typeof body.status === "string" ? body.status : "";
  const matchedWith = typeof body.matchedWith === "string" ? body.matchedWith.trim() : "";
  if (!id || !STATUSES.has(status) || matchedWith.length > 120) return NextResponse.json({ error: "Missing or invalid fields" }, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_coffee_chat_status", { request_id: id, new_status: status, matched_member: matchedWith || undefined });
  if (error) {
    console.error("set_coffee_chat_status failed", error);
    const { body: errorBody, status: code } = mapRpcError(error);
    return NextResponse.json(errorBody, { status: code });
  }
  return NextResponse.json({ ok: true });
}
