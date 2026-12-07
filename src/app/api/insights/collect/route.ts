import { NextRequest, NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-route";
import { checkRateLimitStatus, clientIp } from "@/lib/rate-limit";
import { screeningRpc } from "@/lib/screening-rpc";
import { geoFromHeaders, isBot, MAX_BATCH_BYTES, parseUserAgent, readBatch, toSiteEventRow } from "@/lib/site-insights";

// Collects site-insight events from the browser tracker. Public and session-free. The browser
// sends random visitor and session ids; this route adds device, browser, OS and the Vercel geo
// location, then stores the batch. The client IP is used only for the rate limit and never stored.
export async function POST(req: NextRequest) {
  const userAgent = req.headers.get("user-agent");
  if (isBot(userAgent)) return new NextResponse(null, { status: 204 });

  const parsed = await readJsonBody(req, MAX_BATCH_BYTES);
  if (parsed.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  const batch = parsed.error ? null : readBatch(parsed.data);
  if (!batch) return NextResponse.json({ error: "Invalid events" }, { status: 400 });

  const context = { ...parseUserAgent(userAgent!), ...geoFromHeaders(req.headers), ownHost: req.nextUrl.hostname };
  const rows = batch.events.map((event) => toSiteEventRow(event, batch, context)).filter((row) => row !== null);
  if (!rows.length) return NextResponse.json({ error: "Invalid events" }, { status: 400 });

  const limit = await checkRateLimitStatus(`site-event:${clientIp(req)}`);
  if (limit === "limited") return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (limit === "unavailable") return NextResponse.json({ error: "Try again later" }, { status: 503 });

  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { error } = await screeningRpc(createAdminClient(), "record_site_events", { p_events: rows });
    if (error) {
      console.error("record_site_events failed", error);
      return NextResponse.json({ error: "Try again later" }, { status: 503 });
    }
  } catch (error) {
    console.error("record_site_events unavailable", error);
    return NextResponse.json({ error: "Try again later" }, { status: 503 });
  }
  return new NextResponse(null, { status: 204 });
}
