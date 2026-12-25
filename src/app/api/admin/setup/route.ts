import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { refreshPublicPages } from "@/lib/refresh-public-pages";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // There is no cycleId to check yet: a cycle is being created. create_cycle
  // requires an active OWNER membership itself and is the authoritative gate.
  const isOwner = user.memberships.some((membership) => membership.active && membership.role === "OWNER");
  if (!isOwner) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { body, response } = await readJsonObject(req, 2 * 1024);
  if (response) return response;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120) {
    return NextResponse.json({ error: "A cycle name of at most 120 characters is required" }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_cycle", { cycle_name: name });
  if (error) {
    console.error("create_cycle failed", error);
    return rpcErrorResponse(error);
  }
  refreshPublicPages();
  return NextResponse.json({ id: data }, { status: 201 });
}
