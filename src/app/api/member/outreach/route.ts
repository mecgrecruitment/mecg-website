import { pack } from "@/lib/outreach/wire";
import { teamSession } from "@/lib/outreach/session";
import { mutate, query, readCompany, readWorkspace } from "@/lib/outreach/workspace";
import { bounded, errorResponse, json, sameSite } from "@/lib/outreach/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const limit = 1024 * 1024;
    sameSite(request, limit, "application/json");
    const { env, user } = await teamSession();
    const data: unknown = JSON.parse((await bounded(request, limit)).toString("utf8"));
    const q = query.safeParse(data);
    if (q.success)
      return json(
        q.data.op === "company"
          ? await readCompany(env, user, q.data.id)
          : pack(await readWorkspace(env, user)),
      );
    return json(await mutate(env, user, data));
  } catch (error) {
    return errorResponse(error);
  }
}
