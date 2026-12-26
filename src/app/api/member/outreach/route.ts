import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { readJsonObject } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { canAccessOutreach } from "@/lib/outreach/access";
import {
  getOutreachCompany,
  listOutreachCompanies,
  OutreachError,
  updateHandSend,
  updateOutreachCompany,
} from "@/lib/outreach/fast";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function handleError(error: unknown) {
  if (error instanceof OutreachError) {
    return jsonNoStore({ error: error.message }, error.status);
  }
  if (error instanceof ZodError) {
    return jsonNoStore(
      { error: error.issues.map((i) => i.message).join("; ") || "Invalid request." },
      400,
    );
  }
  console.error("outreach.api_error", error);
  return jsonNoStore({ error: "Unable to reach the outreach database." }, 500);
}

async function requireBoardApi() {
  const user = await currentUser();
  if (!user) return { error: jsonNoStore({ error: "Sign in required." }, 401) };
  if (!canAccessOutreach(user)) {
    return { error: jsonNoStore({ error: "Board access required." }, 403) };
  }
  return { user };
}

export async function GET(request: Request) {
  try {
    const auth = await requireBoardApi();
    if ("error" in auth) return auth.error;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (id) {
      const company = await getOutreachCompany(auth.user.id, id, Number(searchParams.get("slot")) || 1);
      if (!company) return jsonNoStore({ error: "Company not found." }, 404);
      return jsonNoStore({ company });
    }
    const result = await listOutreachCompanies(auth.user.id, {
      view: (searchParams.get("view") as "review" | "send" | "pipeline") || "review",
      stage: searchParams.get("stage") || "all",
      service: searchParams.get("service") || "all",
      draft: (searchParams.get("draft") as "all" | "yes" | "no") || "all",
      sender: searchParams.get("sender") || "me",
      q: searchParams.get("q") || "",
      page: Number(searchParams.get("page") || "1"),
      limit: Number(searchParams.get("limit") || "50"),
    });
    return jsonNoStore(result);
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireBoardApi();
    if ("error" in auth) return auth.error;
    // An approval carries all three emails as shown, well under this.
    const { body, response } = await readJsonObject(request, 128 * 1024);
    if (response) {
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    if ("op" in body) {
      return jsonNoStore(await updateHandSend(auth.user.id, auth.user.name, body));
    }
    const result = await updateOutreachCompany(auth.user.id, auth.user.name, body as Parameters<typeof updateOutreachCompany>[2]);
    return jsonNoStore(result);
  } catch (error) {
    return handleError(error);
  }
}
