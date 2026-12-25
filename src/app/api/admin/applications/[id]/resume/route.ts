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
    if (error) console.error("resume authorization failed", error);
    if (error?.code === "P0002") return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!error || error.code === "42501") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "The resume is temporarily unavailable" }, { status: 503 });
  }
  return streamResume(supabase, path);
}
