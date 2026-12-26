import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { parseDeliveryInput, parseHealthInput } from "@/lib/engagement/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Projects are org-wide, so there is no cycle to check here. The database
// functions decide board versus project-lead access on every call; this route
// only refuses malformed input before the round trip.
type Client = Awaited<ReturnType<typeof createClient>>;

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.memberships.some((membership) => membership.active)) return NextResponse.json({ error: "Membership required." }, { status: 403 });
  const { body: fields, response } = await readJsonObject(request, 64 * 1024, FORM_ERRORS);
  if (response) return response;
  const { action, projectId, revision } = fields;
  if (typeof projectId !== "string" || !projectId || projectId.length > 100) return badRequest("Choose a project.");
  // Health is a single-writer stamp by the lead and carries no revision.
  if (action !== "health" && (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0)) return badRequest("Invalid record revision.");

  let call: (client: Client) => PromiseLike<{ error: { code?: string; message: string } | null }>;
  if (action === "save") {
    const delivery = parseDeliveryInput(fields.delivery);
    if (!delivery.ok) return badRequest(delivery.error);
    call = (client) => client.rpc("save_project_delivery", { target_project_id: projectId, expected_revision: revision as number, payload: delivery.value });
  } else if (action === "health") {
    const parsed = parseHealthInput({ health: fields.health, note: fields.note });
    if (!parsed.ok) return badRequest(parsed.error);
    call = (client) => client.rpc("set_project_health", { target_project_id: projectId, flag: parsed.value.health, note: parsed.value.note });
  } else if (action === "lead") {
    const { leadId } = fields;
    if (leadId !== null && !isUuid(leadId)) return badRequest("Choose a staffed member.");
    call = (client) => client.rpc("set_project_lead", { target_project_id: projectId, expected_revision: revision as number, target_user: leadId });
  } else return badRequest("Unknown action.");

  const client = await createClient();
  const result = await call(client);
  if (result.error) {
    return rpcErrorResponse(result.error, "Could not save. Reload to check the current record before retrying.", { verbose: true });
  }
  return NextResponse.json({ ok: true });
}
