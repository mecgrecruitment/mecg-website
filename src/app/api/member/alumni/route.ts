import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { canUseAlumniDirectory } from "@/lib/alumni/access";
import { parseListingInput } from "@/lib/alumni/model";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Adds or edits the caller's own alumni listing. The database re-checks active
// membership on every call and only ever writes the caller's row; this route
// refuses obvious outsiders and malformed input before the round trip.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canUseAlumniDirectory(user.memberships)) return NextResponse.json({ error: "Active membership required." }, { status: 403 });
  const { body: fields, response } = await readJsonObject(request, 16 * 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).some((key) => !["revision", "listing"].includes(key))) return badRequest("Invalid form.");
  // A first listing is saved at revision 0; an edit names the revision it was opened at.
  const { revision } = fields;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 || revision > 2_147_483_647) return badRequest("Invalid listing revision.");
  const parsed = parseListingInput(fields.listing);
  if (!parsed.ok) return badRequest(parsed.error);

  const client = await createClient();
  const { error } = await client.rpc("save_alumni_listing", { expected_revision: revision, payload: parsed.value });
  if (error) return rpcErrorResponse(error, "Could not save. Reload to check your listing before retrying.", { verbose: true });
  return NextResponse.json({ ok: true });
}
