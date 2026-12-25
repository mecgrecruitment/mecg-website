import { NextRequest, NextResponse } from "next/server";
import { verifiedSession } from "@/lib/identity/clerk-server";
import { screeningRpc } from "@/lib/screening-rpc";
import { createClient } from "@/lib/supabase/server";
import { streamResume } from "@/lib/resume-stream";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await verifiedSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createClient();
  const { data: path, error } = await screeningRpc<string>(supabase, "authorize_resume_access", {
    target_application_id: id,
  });
  if (error || !path) {
    if (error) console.error("resume access denied", error);
    return NextResponse.json({ error: error?.code === "P0002" ? "Not found" : "Forbidden" }, { status: error?.code === "P0002" ? 404 : 403 });
  }
  return streamResume(supabase, path);
}
