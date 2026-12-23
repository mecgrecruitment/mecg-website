import type { NextRequest } from "next/server";
import { handleCron } from "@/lib/outreach/cron-route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// The most every Vercel plan allows. Jobs stop being claimed 20 s earlier.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  return handleCron(request, "control", maxDuration);
}

export async function POST(request: NextRequest) {
  return handleCron(request, "control", maxDuration);
}
