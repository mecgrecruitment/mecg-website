import { NextRequest, NextResponse } from "next/server";
import { verifiedSession } from "@/lib/identity/clerk-server";
import { screeningRpc } from "@/lib/screening-rpc";
import { createClient } from "@/lib/supabase/server";
import { streamResume } from "@/lib/resume-stream";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  if (!(await verifiedSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createClient();
  const { data: path, error } = await screeningRpc<string>(supabase, "authorize_screening_resume", {
    target_assignment_id: assignmentId,
  });
  if (error || !path) {
    if (error) console.error("screening resume access denied", error);
    return NextResponse.json({ error: error?.code === "P0002" ? "Not found" : "Forbidden" }, { status: error?.code === "P0002" ? 404 : 403 });
  }
  return streamResume(supabase, path);
}
