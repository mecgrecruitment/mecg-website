import { NextResponse, type NextRequest } from "next/server";
import { hasValidCronAuthorization } from "@/lib/cron-auth";
import type { CronLane } from "@/lib/outreach/cron";

// Shared by every /api/outreach/cron route. Guarded by CRON_SECRET, never a
// session, and closed when the secret is unset (same as maintenance/reminders).
// Vercel Cron sends a GET; that is safe because the route reads no cookies.
export const safetySeconds = 20;
// Stop claiming new jobs this long before the platform's hard limit, so a
// write to Apollo is never cut off by the function being killed.
export function deadlineFor(start: number, maxDuration: number) {
  return start + Math.max(5, maxDuration - safetySeconds) * 1000;
}
const json = (body: unknown, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function handleCron(request: NextRequest, lane: CronLane, maxDuration: number) {
  const start = Date.now();
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    console.error("outreach cron: CRON_SECRET is unset, refusing to run");
    return json({ error: "Not configured" }, 503);
  }
  if (!hasValidCronAuthorization(request.headers, expected)) return json({ error: "Unauthorized" }, 401);
  if (process.env.MECG_OUTREACH_CRON !== "true") return json({ status: "disabled" }, 200);
  try {
    // Loaded only after authorization, so a refused request touches no
    // database or provider code.
    const { cronJob } = await import("@/lib/outreach/cron");
    const result = (await cronJob(lane, deadlineFor(start, maxDuration))) as { status?: string };
    return json(result, result?.status === "failed" ? 503 : 200);
  } catch (error) {
    // Messages from the outreach library never include recipients or keys.
    console.error("outreach cron failed", lane, error instanceof Error ? error.message.slice(0, 200) : "");
    return json({ error: "Outreach " + lane + " did not complete." }, 503);
  }
}
