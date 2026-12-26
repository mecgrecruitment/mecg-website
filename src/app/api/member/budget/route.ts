import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { canRequestBudget } from "@/lib/budget/access";
import { parseBudgetRequestInput } from "@/lib/budget/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Submits or edits the caller's own budget request. Requests are org-wide, so
// there is no cycle to check. The database re-checks active membership and
// ownership on every call; this route refuses obvious outsiders and malformed
// input before the round trip.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canRequestBudget(user.memberships)) return NextResponse.json({ error: "Active membership required." }, { status: 403 });
  const { body: fields, response } = await readJsonObject(request, 16 * 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).some((key) => !["id", "revision", "request"].includes(key))) return badRequest("Invalid form.");
  const { id, revision } = fields;
  if (id !== null && !isUuid(id)) return badRequest("Invalid request.");
  // A new request starts from revision 0; an edit names the revision it was opened at.
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || (id === null ? revision !== 0 : revision < 1)) return badRequest("Invalid record revision.");
  const parsed = parseBudgetRequestInput(fields.request);
  if (!parsed.ok) return badRequest(parsed.error);

  const client = await createClient();
  const { error } = await client.rpc("save_budget_request", { target_id: id, expected_revision: revision, payload: parsed.value });
  if (error) return rpcErrorResponse(error, "Could not save. Reload to check your requests before retrying.", { verbose: true });
  return NextResponse.json({ ok: true });
}
