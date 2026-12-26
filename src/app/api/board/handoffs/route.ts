import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { isUuid, parseHandoffInput } from "@/lib/officer-handoff/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Handoffs are org-wide, so there is no cycle to check. The database function
// re-checks active Board or Owner membership and who can be named as an
// officer on every call; this route refuses obvious non-board callers and
// malformed input before the round trip.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.memberships.some((membership) => membership.active && ["BOARD", "OWNER"].includes(membership.role))) {
    return NextResponse.json({ error: "Board access required." }, { status: 403 });
  }
  const { body: fields, response } = await readJsonObject(request, 64 * 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).some((key) => !["id", "revision", "handoff"].includes(key))) return badRequest("Invalid form.");
  const { id, revision } = fields;
  if (id !== null && !isUuid(id)) return badRequest("Invalid handoff.");
  // A new handoff starts from revision 0; an edit names the revision it was opened at.
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || (id === null ? revision !== 0 : revision < 1)) return badRequest("Invalid record revision.");
  const handoff = parseHandoffInput(fields.handoff);
  if (!handoff.ok) return badRequest(handoff.error);
  if (id === null && handoff.value.items.some((item) => item.id !== null)) return badRequest("Check the checklist items.");

  const client = await createClient();
  const { error } = await client.rpc("save_officer_handoff", { target_id: id, expected_revision: revision, payload: handoff.value });
  if (error) {
    return rpcErrorResponse(error, "Could not save. Reload to check the current handoff before retrying.", { verbose: true });
  }
  return NextResponse.json({ ok: true });
}
