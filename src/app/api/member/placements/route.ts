import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { canUseAlumniDirectory } from "@/lib/alumni/access";
import { parsePlacementInput } from "@/lib/placement-map/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Adds or edits a placement on the map. { id: null, revision: 0 } adds one;
// { id, revision } edits it. The database re-checks membership on every call,
// keeps members to their own entries and lets only the board write named
// entries for other people. This route also checks the city is on the list.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canUseAlumniDirectory(user.memberships)) return NextResponse.json({ error: "Active membership required." }, { status: 403 });
  const { body: fields, response } = await readJsonObject(request, 4 * 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).length !== 3 || !["id", "revision", "placement"].every((key) => key in fields)) return badRequest("Invalid form.");
  const { id, revision } = fields;
  if (id !== null && !isUuid(id)) return badRequest("Invalid entry.");
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 || revision > 2_147_483_647) return badRequest("Invalid revision.");
  if ((id === null) !== (revision === 0)) return badRequest("Invalid revision.");
  const parsed = parsePlacementInput(fields.placement);
  if (!parsed.ok) return badRequest(parsed.error);

  const client = await createClient();
  const { error } = await client.rpc("save_placement", { target_id: id, expected_revision: revision, payload: parsed.value });
  if (error) return rpcErrorResponse(error, "Could not save. Reload to check the map before retrying.", { verbose: true });
  return NextResponse.json({ ok: true });
}
