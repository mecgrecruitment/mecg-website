import { NextResponse } from "next/server";
import type { createClient } from "@/lib/supabase/server";

type DocumentStorage = Pick<Awaited<ReturnType<typeof createClient>>, "storage">;

type DocumentResponse = {
  bucket: string;
  contentType: string;
  unavailable: string;
  disposition?: string;
};

// Only call after a caller-scoped policy has authorized this exact object.
// Keep its credential server-side and reauthorize each browser request.
export async function streamDocument(supabase: DocumentStorage, path: string, document: DocumentResponse) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const { data, error } = await supabase.storage.from(document.bucket).createSignedUrl(path, 60);
    if (!error && data?.signedUrl) {
      const upstream = await fetch(data.signedUrl, { cache: "no-store" });
      if (upstream.ok && upstream.body) {
        headers.set("Content-Type", document.contentType);
        headers.set("X-Content-Type-Options", "nosniff");
        if (document.disposition) headers.set("Content-Disposition", document.disposition);
        return new NextResponse(upstream.body, { headers });
      }
    }
  } catch {
    // Provider errors may contain the signed credential or private object path.
  }
  return NextResponse.json({ error: document.unavailable }, { status: 502, headers });
}

export function streamResume(supabase: DocumentStorage, path: string) {
  return streamDocument(supabase, path, {
    bucket: "resumes",
    contentType: "application/pdf",
    disposition: 'inline; filename="resume.pdf"',
    unavailable: "The resume is temporarily unavailable",
  });
}
