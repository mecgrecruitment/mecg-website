import { NextRequest, NextResponse } from "next/server";
import { mapRpcError, readJsonBody } from "@/lib/api-route";
import { howHeardWithSource, LINK_SOURCE_COOKIE, normalizeLinkSource } from "@/lib/link-source";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { createPublicClient } from "@/lib/supabase/public";

const MAX_BODY_BYTES = 8 * 1024;
const MAX_OPTIONAL_LENGTH = 200;

export async function POST(req: NextRequest) {
  const parsed = await readJsonBody(req, MAX_BODY_BYTES);
  if (parsed.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  if (parsed.error || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = parsed.data as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!name || name.length > 120 || !email || email.length > 254) {
    return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
  }
  const optional: Record<"uniqname" | "classYear" | "howHeard", string | undefined> = { uniqname: undefined, classYear: undefined, howHeard: undefined };
  for (const field of ["uniqname", "classYear", "howHeard"] as const) {
    const value = body[field];
    if (value == null || value === "") continue;
    if (typeof value !== "string" || value.trim().length > MAX_OPTIONAL_LENGTH) {
      return NextResponse.json({ error: "Check the form fields and try again" }, { status: 400 });
    }
    optional[field] = value.trim() || undefined;
  }
  // submit_interest is a public RPC, so this route never needs a session. That
  // is what lets src/proxy.ts list it as session-free: the anon client keeps the
  // interest form working even when Clerk is unreachable. checkRateLimit is
  // unaffected -- it builds its own service-role client.
  const supabase = createPublicClient();
  const ip = clientIp(req);
  if (!(await checkRateLimit(`interest:${ip}`))) {
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  }
  const { error } = await supabase.rpc("submit_interest", {
    full_name: name,
    email,
    uniqname: optional.uniqname,
    class_year: optional.classYear,
    // The rush link tag the student arrived through (set by LinkSourceTracker), appended to what they typed.
    how_heard: howHeardWithSource(optional.howHeard, normalizeLinkSource(req.cookies.get(LINK_SOURCE_COOKIE)?.value)),
  });
  if (error) {
    console.error("submit_interest failed", error);
    const { body: errorBody, status } = mapRpcError(error);
    return NextResponse.json(errorBody, { status });
  }
  return NextResponse.json({ ok: true });
}
