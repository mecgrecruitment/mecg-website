import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { badRequest, isUuid, readJsonObject, rpcErrorResponse } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";

const FORM_ERRORS = { unreadable: "Invalid or oversized form.", notObject: "Invalid form." };

// Removes a placement: the caller's own (needs only a signed-in account, so
// leaving the club never blocks it), or any entry for the board. The database
// decides; this route only checks shape.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { body: fields, response } = await readJsonObject(request, 1024, FORM_ERRORS);
  if (response) return response;
  if (Object.keys(fields).length !== 1 || !isUuid(fields.id)) return badRequest("Invalid entry.");

  const client = await createClient();
  const { error } = await client.rpc("remove_placement", { target_id: fields.id });
  if (error) return rpcErrorResponse(error, "Could not remove the entry. Reload to check before retrying.", { verbose: true });
  return NextResponse.json({ ok: true });
}
