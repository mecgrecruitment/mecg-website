import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Removes an alumni listing. { id: null } opts the caller out of their own
// listing, which needs only a signed-in account so that leaving the club never
// blocks opting out. { id } removes that listing: the caller's own, or anyone's
// for a board member. The database decides; this route only checks shape.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body: fields, response } = await readJsonObject(request, 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).length !== 1 || !("id" in fields)) return badRequest("Invalid form.");
  const { id } = fields;
  if (id !== null && !isUuid(id)) return badRequest("Invalid listing.");

  const client = await createClient();
  const { data, error } = await client.rpc("remove_alumni_listing", { target_id: id });
  if (error) return rpcErrorResponse(error, "Could not remove the listing. Reload to check before retrying.", { verbose: true });
  return NextResponse.json({ ok: true, removed: data === true });
}
