import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { streamDocument } from "@/lib/document-stream";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ assignmentId: string; documentId: string }> },
) {
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { assignmentId, documentId } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("authorize_take_home_review_file", {
    target_assignment_id: assignmentId,
    target_document_id: documentId,
  });
  const file = data?.[0];
  if (error || !file?.object_path || !file.file_name) {
    const missing = error?.code === "P0002" || !error;
    return NextResponse.json({ error: missing ? "Not found" : "Forbidden" }, { status: missing ? 404 : 403 });
  }

  const filename = encodeURIComponent(file.file_name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
  return streamDocument(createAdminClient(), file.object_path, {
    bucket: "take-home",
    contentType: "application/octet-stream",
    disposition: `attachment; filename*=UTF-8''${filename}`,
    unavailable: "The submission file is temporarily unavailable",
  });
}
