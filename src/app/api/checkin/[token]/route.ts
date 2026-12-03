import { createHash } from "node:crypto";
import { after, NextResponse } from "next/server";
import { mapRpcError } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { checkinThanksEmail, nextEventAfterCheckin } from "@/lib/checkin-thanks";
import { sendEmail } from "@/lib/email";
import { fetchPublicRecruitment, isApplicationWindowOpen } from "@/lib/public-recruitment";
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
  // First check-in only: thank them and name the next public event. Sent after the response so
  // a slow mail provider never holds up the line at the door.
  if (!data && user.email) {
    after(async () => {
      const recruitment = await fetchPublicRecruitment();
      const email = checkinThanksEmail({
        name: user.name,
        next: nextEventAfterCheckin(recruitment.events),
        applicationsOpen: Boolean(recruitment.cycle && isApplicationWindowOpen(recruitment.cycle)),
      });
      const tokenKey = createHash("sha256").update(token).digest("hex").slice(0, 16);
      const sent = await sendEmail({ to: user.email, ...email, idempotencyKey: `checkin-thanks-${user.id}-${tokenKey}` });
      if (!sent) console.warn("checkin thanks email not sent");
    });
  }
  return NextResponse.json({ alreadyCheckedIn: data }, { status: data ? 200 : 201 });
}
