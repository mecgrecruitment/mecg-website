import { escapeHtml, wrapEmail } from "@/lib/email";
import { formatRecruitmentEventTime, type PublicRecruitmentEvent } from "@/lib/public-recruitment";
import { SITE_URL } from "@/lib/seo";

// The next public event that has not started yet, skipping anything that starts within the hour
// so tonight's event is not suggested back to someone standing in it.
export function nextEventAfterCheckin(events: ReadonlyArray<PublicRecruitmentEvent>, now = Date.now()) {
  return [...events]
    .filter((event) => Date.parse(event.startsAt) > now + 60 * 60 * 1000)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null;
}

export function checkinThanksEmail(input: { name: string; next: PublicRecruitmentEvent | null; applicationsOpen: boolean }) {
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const next = input.next;
  const nextLine = next
    ? `<p>Next up: <strong>${escapeHtml(next.name)}</strong>, ${escapeHtml(formatRecruitmentEventTime(next.startsAt, next.endsAt))}${next.location ? ` at ${escapeHtml(next.location)}` : ""}. <a href="${SITE_URL}/api/events/${encodeURIComponent(next.id)}/ics" style="color:#3f63af;">Add it to your calendar</a>.</p>`
    : "<p>Every rush date is on our site, and we will email you if anything changes.</p>";
  const html = wrapEmail(
    `<p>Hi ${escapeHtml(first)},</p>
     <p>Thanks for coming out to MECG today. It was good to meet you.</p>
     ${nextLine}
     <p>Questions about rush or the application? Reply to this email and the Board will get back to you.</p>`,
    input.applicationsOpen ? { label: "Start your application", href: `${SITE_URL}/apply` } : { label: "See all rush dates", href: `${SITE_URL}/join#rush-dates` },
  );
  return { subject: next ? `Thanks for coming. Next up: ${next.name}` : "Thanks for coming out to MECG", html };
}
