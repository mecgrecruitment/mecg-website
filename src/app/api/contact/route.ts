import { NextRequest, NextResponse } from "next/server";
import { contactErrors } from "@/lib/contact-validation";
import { readJsonBody } from "@/lib/api-route";
import { drainSoon } from "@/lib/kernel/drain-soon";
import { checkRateLimitStatus, clientIp } from "@/lib/rate-limit";

const MAX_BODY_BYTES = 16 * 1024;


function textField(body: Record<string, unknown>, name: string) {
  return typeof body[name] === "string" ? body[name].trim() : "";
}

export async function POST(request: NextRequest) {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES);
  if (parsed.error === "too_large") return NextResponse.json({ error: "Message is too large" }, { status: 413 });
  if (parsed.error || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  }

  const body = parsed.data as Record<string, unknown>;
  if (textField(body, "website")) return NextResponse.json({ ok: true });

  const name = textField(body, "name");
  const email = textField(body, "email");
  const subject = textField(body, "subject");
  const message = textField(body, "message");

  const fields = contactErrors({ name, email, subject, message });
  if (Object.keys(fields).length) return NextResponse.json({ error: "Check the highlighted fields and try again.", fields }, { status: 400 });

  const requestId = textField(body, "requestId");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return NextResponse.json({ error: "Reload this page before sending your message. Keep a copy of your answers." }, { status: 400 });
  }

  const ip = clientIp(request);
  const rateLimit = await checkRateLimitStatus(`contact:${ip}`);
  if (rateLimit === "unavailable") return NextResponse.json({ error: "Message delivery is temporarily unavailable. Your answers are still here; try later or email mecg-board@umich.edu." }, { status: 503 });
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "Too many messages. Try again later." }, { status: 429 });
  }

  // Durable first: the message is queued, then sent by the drain (immediately after
  // this response, or on the next scheduled run). The request id is the job key, so
  // an unconfirmed retry from the same page queues nothing new.
  let queued = false;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { error } = await createAdminClient().rpc("job_enqueue", {
      p_kind: "mail.contact",
      p_payload: { name, email, subject, message },
      p_idempotency_key: `contact/${requestId}`,
      p_max_attempts: 8,
    });
    queued = !error;
    if (error) console.error("contact enqueue failed", { code: error.code });
  } catch {
    console.error("contact enqueue failed");
  }
  if (!queued) return NextResponse.json({ error: "Your message could not be saved. It is still here; retry without editing, or email mecg-board@umich.edu for help." }, { status: 502 });
  drainSoon(["mail.contact"]);
  return NextResponse.json({ ok: true });
}
