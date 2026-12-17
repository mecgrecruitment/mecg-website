import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mapRpcErrorVerbose, readJsonBody } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { canUseAlumniDirectory } from "@/lib/alumni/access";
import { parsePlacementInput } from "@/lib/placement-map/model";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

// Adds or edits a placement on the map. { id: null, revision: 0 } adds one;
// { id, revision } edits it. The database re-checks membership on every call,
// keeps members to their own entries and lets only the board write named
// entries for other people. This route also checks the city is on the list.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canUseAlumniDirectory(user.memberships)) return NextResponse.json({ error: "Active membership required." }, { status: 403 });
  const body = await readJsonBody(request, 4 * 1024);
  if (body.error) return NextResponse.json({ error: "Invalid or oversized form." }, { status: body.error === "too_large" ? 413 : 400 });
  const input = body.data;
  if (!input || typeof input !== "object" || Array.isArray(input)) return bad("Invalid form.");
  const fields = input as Record<string, unknown>;
  if (Object.keys(fields).length !== 3 || !["id", "revision", "placement"].every((key) => key in fields)) return bad("Invalid form.");
  const { id, revision } = fields;
  if (id !== null && (typeof id !== "string" || !uuid.test(id))) return bad("Invalid entry.");
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 || revision > 2_147_483_647) return bad("Invalid revision.");
  if ((id === null) !== (revision === 0)) return bad("Invalid revision.");
  const parsed = parsePlacementInput(fields.placement);
  if (!parsed.ok) return bad(parsed.error);

  const client = await createClient();
  const { error } = await client.rpc("save_placement", { target_id: id, expected_revision: revision, payload: parsed.value });
  if (error) {
    const mapped = mapRpcErrorVerbose(error, "Could not save. Reload to check the map before retrying.");
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
  return NextResponse.json({ ok: true });
}
