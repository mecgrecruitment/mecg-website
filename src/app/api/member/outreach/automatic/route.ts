import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { download } from "@/lib/outreach/attachments";
import { automaticCompany, automaticList, runAutomatic } from "@/lib/outreach/automatic";
import { Refused } from "@/lib/outreach/contract";
import { teamSession } from "@/lib/outreach/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
function failure(error: unknown) {
  if (error instanceof Refused) return json({ error: error.message }, error.status);
  if (error instanceof ZodError) return json({ error: "Invalid request." }, 400);
  console.error("outreach automatic request failed");
  return json({ error: "The outreach database did not respond. Try again." }, 500);
}

export async function GET(request: NextRequest) {
  try {
    const { user, env } = await teamSession();
    const params = request.nextUrl.searchParams;
    const packet = params.get("packet");
    if (packet) {
      const file = await download(env, user, packet, "packet");
      return new Response(Buffer.from(file.bytes), {
        headers: {
          ...headers,
          "Content-Type": "application/pdf",
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const id = params.get("id");
    return json(id ? await automaticCompany(env, user, id) : await automaticList(env, user));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return json({ error: "Forbidden" }, 403);
  try {
    const { user, env } = await teamSession();
    return json(await runAutomatic(env, user, await request.json()));
  } catch (error) {
    return failure(error);
  }
}
