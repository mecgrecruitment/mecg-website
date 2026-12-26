import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { refreshPublicPages } from "@/lib/refresh-public-pages";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body, response } = await readJsonObject(req, 32 * 1024);
  if (response) return response;
  const supabase = await createClient();

  // Projects are org-wide rather than cycle-scoped, so there is no cycle to
  // check a permission against here. Both RPCs require an active BOARD or
  // OWNER membership and re-check it themselves.
  let data: unknown;
  let error: { code?: string; message: string } | null = null;

  if (body.action === "SAVE") {
    if (!body.project || typeof body.project !== "object" || Array.isArray(body.project)) {
      return NextResponse.json({ error: "A project is required" }, { status: 400 });
    }
    // upsert_project matches on slug alone, so a taken or changed slug would
    // overwrite another project or copy this one.
    const { id, slug } = body.project as { id?: unknown; slug?: unknown };
    const holder = await supabase.from("projects").select("id").eq("slug", String(slug ?? "").trim().toLowerCase()).maybeSingle();
    if (holder.error) {
      console.error("project slug lookup failed", holder.error);
      return NextResponse.json({ error: "Could not save the project" }, { status: 500 });
    }
    if ((holder.data?.id ?? "") !== (id || "")) {
      return NextResponse.json({ error: id ? "A saved project's URL slug can't be changed" : "Another project already uses that URL slug" }, { status: 409 });
    }
    ({ data, error } = await supabase.rpc("upsert_project", { project: body.project as Json }));
  } else if (body.action === "STAFF") {
    if (typeof body.projectId !== "string" || !body.projectId) {
      return NextResponse.json({ error: "A project is required" }, { status: 400 });
    }
    if (!Array.isArray(body.members)) {
      return NextResponse.json({ error: "Members must be a list" }, { status: 400 });
    }
    ({ data, error } = await supabase.rpc("set_project_staffing", { target_project_id: body.projectId, members: body.members as Json }));
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  if (error) {
    console.error("project action failed", error);
    return rpcErrorResponse(error, "Could not save the project");
  }
  if (body.action === "SAVE") refreshPublicPages();
  return NextResponse.json({ ok: true, result: data ?? null });
}
