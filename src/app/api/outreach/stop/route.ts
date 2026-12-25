import { after, NextResponse, type NextRequest } from "next/server";
import { Refused } from "@/lib/outreach/contract";
import { withActor } from "@/lib/outreach/database";
import { teamSession } from "@/lib/outreach/session";
import { requestControl } from "@/lib/outreach/workspace";
import { drainStops } from "@/lib/outreach/cron";
import { deadlineFor } from "@/lib/outreach/cron-route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const json = (body: unknown, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// The emergency stop. Records the request (freezes enrollment in the same
// transaction), then drains the kill job right after the response instead of
// waiting for the next control cron. The cron remains the backstop.
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return json({ error: "Forbidden" }, 403);
  const start = Date.now();
  try {
    const { user, env } = await teamSession();
    await withActor(env, user, true, (ctx) => requestControl(ctx, "kill"));
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status);
    console.error("outreach stop request failed");
    return json({ error: "The stop could not be recorded. Try again." }, 500);
  }
  after(() => drainStops(deadlineFor(start, maxDuration)));
  return json({ queued: true }, 202);
}
