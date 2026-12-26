import { NextRequest, NextResponse } from "next/server";
import { mapRpcError, readJsonBody } from "@/lib/api-route";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const MAX_BODY_BYTES = 8 * 1024;
const LIMITS = { uniqname: 40, major: 120, topics: 600, availability: 300 } as const;

// A student asks for a coffee chat with a member before applying. No session is read, so this route
// stays up through a Clerk outage (see src/proxy.ts). Only the service role may call
// request_coffee_chat, which keeps every request behind the rate limit below.
export async function POST(req: NextRequest) {
  const parsed = await readJsonBody(req, MAX_BODY_BYTES);
  if (parsed.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  if (parsed.error || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = parsed.data as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!name || name.length > 120 || !email || email.length > 254 || !email.includes("@")) {
    return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
  }
  const optional: Partial<Record<keyof typeof LIMITS, string>> = {};
  for (const field of Object.keys(LIMITS) as Array<keyof typeof LIMITS>) {
    const value = body[field];
    if (value == null || value === "") continue;
    if (typeof value !== "string" || value.trim().length > LIMITS[field]) {
      return NextResponse.json({ error: "Check the form fields and try again" }, { status: 400 });
    }
    optional[field] = value.trim() || undefined;
  }
  if (!(await checkRateLimit(`coffee-chat:${clientIp(req)}`))) {
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  }
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { error } = await createAdminClient().rpc("request_coffee_chat", {
    full_name: name,
    email,
    uniqname: optional.uniqname,
    major: optional.major,
    topics: optional.topics,
    availability: optional.availability,
  });
  if (error) {
    console.error("request_coffee_chat failed", error);
    const { body: errorBody, status } = mapRpcError(error);
    return NextResponse.json(errorBody, { status });
  }
  return NextResponse.json({ ok: true });
}
