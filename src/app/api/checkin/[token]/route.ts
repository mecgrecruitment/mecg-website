import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { mapRpcError } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { drainSoon } from "@/lib/kernel/drain-soon";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in before checking in" }, { status: 401 });
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in", { raw_token: token });
  if (error) {
    console.error("check_in failed", error);
    const { body, status } = mapRpcError(error);
    return NextResponse.json(body, { status });
  }
  // First check-in only: queue the thanks, which names the next public event when it
  // sends. The queue write is best effort and separate from check_in: a missed thanks
  // must never fail the line at the door, and the key makes a repeat scan harmless.
  if (!data && user.email) {
    const tokenKey = createHash("sha256").update(token).digest("hex").slice(0, 16);
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { error: queueError } = await createAdminClient().rpc("job_enqueue", {
        p_kind: "mail.checkin_thanks",
        p_payload: { email: user.email, name: user.name },
        p_idempotency_key: `checkin-thanks-${user.id}-${tokenKey}`,
        p_max_attempts: 5,
      });
      if (queueError) console.warn("checkin thanks not queued", { code: queueError.code });
      else drainSoon(["mail.checkin_thanks"]);
    } catch {
      console.warn("checkin thanks not queued");
    }
  }
  return NextResponse.json({ alreadyCheckedIn: data }, { status: data ? 200 : 201 });
}
