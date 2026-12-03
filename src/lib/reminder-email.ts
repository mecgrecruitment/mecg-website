import { escapeHtml, wrapEmail } from "@/lib/email";

export type ReminderContent = { kind: string; name: string; detail: string };

// Subject and body for each reminder kind rush.pending_reminders returns.
export function reminderEmail(reminder: ReminderContent, due: string) {
  if (reminder.kind === "APPLICATION_DRAFT") {
    const first = reminder.name.trim().split(/\s+/)[0] || "there";
    return {
      subject: `Your MECG application is still a draft. Applications close ${due}`,
      html: wrapEmail(
        `<p>Hi ${escapeHtml(first)},</p><p>You started an application for ${escapeHtml(reminder.detail || "MECG")} but haven't submitted it yet. Applications close ${escapeHtml(due)}.</p><p>Your answers are saved. Pick up where you left off and press Submit when you're ready. Questions? Reply to this email.</p>`,
        { label: "Finish your application", href: "https://mecgmichigan.com/apply" },
      ),
    };
  }
  return {
    subject: `Evaluations for ${reminder.detail} close ${due}`,
    html: wrapEmail(
      `<p>Hi ${escapeHtml(reminder.name)},</p><p>You still have evaluations open for ${escapeHtml(reminder.detail)}. The round closes ${escapeHtml(due)}.</p>`,
      { label: "Open your evaluations", href: "https://mecgmichigan.com/member" },
    ),
  };
}

