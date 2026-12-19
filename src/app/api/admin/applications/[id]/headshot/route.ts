import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { streamDocument } from "@/lib/document-stream";
import { screeningRpc } from "@/lib/screening-rpc";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createClient();
  const { data: path, error } = await screeningRpc<string>(supabase, "authorize_headshot_access", {
    target_application_id: id,
  });
  if (error || typeof path !== "string" || !path) {
    if (error) console.error("headshot access denied", error);
    return NextResponse.json({ error: error?.code === "P0002" ? "Not found" : "Forbidden" }, { status: error?.code === "P0002" ? 404 : 403 });
  }
  // The bucket has no storage.objects policies. Use the service client only
  // after the caller-scoped RPC has authorized this path.
  return streamDocument(createAdminClient(), path, {
    bucket: "candidate-photos",
    contentType: path.endsWith(".jpg") ? "image/jpeg" : "image/webp",
    unavailable: "The photo is temporarily unavailable",
  });
}
