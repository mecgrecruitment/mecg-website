import { teamSession } from "@/lib/outreach/session";
import { attach, download } from "@/lib/outreach/attachments";
import { check } from "@/lib/outreach/contract";
import { bounded, errorResponse, json, privateHeaders, sameSite } from "@/lib/outreach/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const { env, user } = await teamSession();
    const query = new URL(request.url).searchParams;
    const kind = query.get("kind") === "file" ? "file" : "packet";
    const file = await download(env, user, query.get("id") ?? "", kind);
    const mode = kind === "packet" ? "inline" : "attachment";
    return new Response(file.bytes, {
      headers: {
        ...privateHeaders,
        "Content-Type": file.type,
        "Content-Disposition":
          mode +
          "; filename*=UTF-8''" +
          encodeURIComponent(file.name).replace(
            /['()*]/g,
            (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
          ),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const limit = 11 * 1024 * 1024;
    sameSite(request, limit, "multipart/form-data");
    const { env, user } = await teamSession();
    const form = await new Response(await bounded(request, limit), {
      headers: { "Content-Type": request.headers.get("content-type")! },
    }).formData();
    const file = form.get("file"),
      manifest = form.get("manifest"),
      id = form.get("id"),
      version = Number(form.get("version"));
    check(
      typeof id === "string" && Number.isSafeInteger(version) && version > 0 && file instanceof File,
      "Select the file and company.",
    );
    const packet = form.get("kind") === "packet";
    check(
      !packet || (manifest instanceof File && manifest.size <= 8192),
      "Include the manifest produced with this packet.",
    );
    await attach(
      env,
      user,
      id,
      version,
      file.name,
      new Uint8Array(await file.arrayBuffer()),
      packet && manifest instanceof File ? JSON.parse(await manifest.text()) : undefined,
    );
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
