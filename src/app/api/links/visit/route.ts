import { NextRequest, NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-route";
import { normalizeLinkSource } from "@/lib/link-source";
import { checkRateLimitStatus, clientIp } from "@/lib/rate-limit";
import { screeningRpc } from "@/lib/screening-rpc";

// Counts one visit for a rush link tag. Public and session-free: the visitor is anonymous and nothing
// about them is stored, only the tag and the day. The rate limit (120 per IP per hour) keeps one
// person from inflating a count; the browser also reports each tag at most once a day.
export async function POST(req: NextRequest) {
  const parsed = await readJsonBody(req, 1024);
  if (parsed.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data as Record<string, unknown> : null;
  const source = normalizeLinkSource(body?.source);
  if (parsed.error || !source) return NextResponse.json({ error: "Invalid link tag" }, { status: 400 });

  const limit = await checkRateLimitStatus(`link-visit:${clientIp(req)}`);
  if (limit === "limited") return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (limit === "unavailable") return NextResponse.json({ error: "Try again later" }, { status: 503 });

  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { error } = await screeningRpc(createAdminClient(), "record_link_visit", { link_source: source });
    if (error) {
      console.error("record_link_visit failed", error);
      return NextResponse.json({ error: "Try again later" }, { status: 503 });
    }
  } catch (error) {
    console.error("record_link_visit unavailable", error);
    return NextResponse.json({ error: "Try again later" }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
