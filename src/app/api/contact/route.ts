import { NextRequest, NextResponse } from "next/server";
import { contactErrors } from "@/lib/contact-validation";
import { readJsonBody } from "@/lib/api-route";
import { escapeHtml, sendEmailDetailed, wrapEmail } from "@/lib/email";
import { checkRateLimitStatus, clientIp } from "@/lib/rate-limit";

const MAX_BODY_BYTES = 16 * 1024;

function clientInquiryRecipients() {
  const recipients = process.env.CLIENT_INQUIRY_RECIPIENTS?.split(",").map((address) => address.trim()) ?? [];
  const unique = new Set(recipients.map((address) => address.toLowerCase()));
  if (recipients.length !== 4 || unique.size !== 4 || recipients.some((address) => !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(address) || address.length > 254)) {
    return null;
  }
  return recipients;
}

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
  if (body.topic !== undefined && body.topic !== "project" && body.topic !== "general") {
    return NextResponse.json({ error: "Choose a contact topic and try again." }, { status: 400 });
  }
  // Older website forms did not submit a topic. Service links supplied this subject suffix.
  const isProject = body.topic === "project" || (body.topic === undefined && / project inquiry$/i.test(subject));
  const contactHelp = isProject ? "Try again later." : "Try again later or email mecg-board@umich.edu.";

  const fields = contactErrors({ name, email, subject, message });
  if (Object.keys(fields).length) return NextResponse.json({ error: "Check the highlighted fields and try again.", fields }, { status: 400 });

  const requestId = textField(body, "requestId");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return NextResponse.json({ error: "Reload this page before sending your message. Keep a copy of your answers." }, { status: 400 });
  }

  const ip = clientIp(request);
  const rateLimit = await checkRateLimitStatus(`contact:${ip}`);
  if (rateLimit === "unavailable") return NextResponse.json({ error: `Message delivery is temporarily unavailable. Your answers are still here. ${contactHelp}` }, { status: 503 });
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "Too many messages. Try again later." }, { status: 429 });
  }

  const to = isProject ? clientInquiryRecipients() : process.env.CONTACT_TO_EMAIL?.trim() || "mecg-board@umich.edu";
  if (!to) {
    console.error("Client inquiry recipients are missing or invalid");
    return NextResponse.json({ error: `Project inquiry delivery is temporarily unavailable. Your answers are still here. ${contactHelp}` }, { status: 503 });
  }

  const delivery = await sendEmailDetailed({
    idempotencyKey: `contact/${requestId}`,
    to,
    replyTo: email,
    subject: `${isProject ? "MECG project inquiry" : "MECG website"}: ${subject}`,
    html: wrapEmail([
      `<p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>`,
      `<p><strong>Subject:</strong> ${escapeHtml(subject)}</p>`,
      `<p><strong>Message:</strong></p>`,
      `<p>${escapeHtml(message).replaceAll("\n", "<br>")}</p>`,
    ].join("")),
  });

  if (!delivery.delivered || !delivery.providerMessageId?.trim()) return NextResponse.json({ error: `Delivery could not be confirmed. Your message is still here. Retry without editing. ${isProject ? "" : "You can also email mecg-board@umich.edu."}`.trim() }, { status: 502 });
  return NextResponse.json({ ok: true });
}
