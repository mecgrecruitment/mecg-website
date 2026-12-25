import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { screeningRpc } from "@/lib/screening-rpc";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Streams the bytes: an <img> pointed at Supabase would need that origin in the
// CSP img-src, and it would leave a signed URL to an applicant's face in the DOM
// and in browser history. Same-origin bytes need neither.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Both checks are read-only and the RPC identifies the caller from the session
  // itself, so they run together. The session answer is still used first, and
  // nothing reaches storage until both have passed.
  const access = createClient().then((supabase) => screeningRpc<string>(supabase, "authorize_headshot_access", {
    target_application_id: id,
  }));
  // A signed-out caller gets the 401 even when the access check fails outright.
  access.catch(() => {});
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: path, error } = await access;
  if (error || typeof path !== "string" || !path) {
    if (error) console.error("headshot authorization failed", error);
    if (error?.code === "P0002") return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!error || error.code === "42501") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "The photo is temporarily unavailable" }, { status: 503 });
  }
  // The bucket has no storage.objects policies, so only the service-role client
  // can read it.
  const { data: blob, error: downloadError } = await createAdminClient().storage.from("candidate-photos").download(path);
  if (downloadError || !blob) {
    console.error("headshot download failed", downloadError);
    return NextResponse.json({ error: "The photo is temporarily unavailable" }, { status: 502 });
  }
  // Follow the stored object: the browser encodes WebP where it can and JPEG
  // where it cannot, so both extensions exist in the bucket.
  return new NextResponse(blob, {
    headers: {
      "Content-Type": path.endsWith(".jpg") ? "image/jpeg" : "image/webp",
      // private keeps it out of shared caches; the short max-age stops the
      // roster refetching every face on every navigation without holding a
      // stale one long after a conflict declaration revokes access.
      "Cache-Control": "private, max-age=60",
    },
  });
}
