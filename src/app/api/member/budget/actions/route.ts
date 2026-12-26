import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { canRequestBudget, canReviewBudget } from "@/lib/budget/access";
import { actions, parseActionPayload, type BudgetAction } from "@/lib/budget/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Moves a request on: the requester withdraws; the board approves, denies or
// records that it was paid. The database re-checks the role, that nobody acts
// on their own request, the status and the revision on every call.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body: fields, response } = await readJsonObject(request, 8 * 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).some((key) => !["id", "revision", "action", "payload"].includes(key))) return badRequest("Invalid form.");
  const { id, revision, action } = fields;
  if (!(actions as readonly unknown[]).includes(action)) return badRequest("Unknown action.");
  const step = action as BudgetAction;
  const allowed = step === "WITHDRAW" ? canRequestBudget(user.memberships) : canReviewBudget(user.memberships);
  if (!allowed) return NextResponse.json({ error: step === "WITHDRAW" ? "Active membership required." : "Board access required." }, { status: 403 });
  if (!isUuid(id)) return badRequest("Invalid request.");
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) return badRequest("Invalid record revision.");
  const payload = parseActionPayload(step, fields.payload);
  if (!payload.ok) return badRequest(payload.error);

  const client = await createClient();
  const { error } = await client.rpc("act_on_budget_request", { target_id: id, expected_revision: revision, action: step, payload: payload.value });
  if (error) return rpcErrorResponse(error, "Could not save. Reload to check the request before retrying.", { verbose: true });
  return NextResponse.json({ ok: true });
}
