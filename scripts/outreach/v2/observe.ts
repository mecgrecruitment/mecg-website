/** Controlled, read-only evidence collection. No create, stop, enrich, stage,
 * sequence enrollment, reply or send operation is available in this module. */
import { z } from "zod";
import {
  list,
  providerPages,
  str,
  type Transport,
  type ApiObject,
} from "../../../src/lib/outreach/apollo.ts";
import { check } from "../../../src/lib/outreach/contract.ts";
import { digest } from "../../../src/lib/outreach/database.ts";
import {
  campaignStatus,
  dispatchMismatch,
  moment,
  replyKind,
  statusCode,
} from "../../../src/lib/outreach/events.ts";
import { isBusinessDay, localClock } from "../../../src/lib/outreach/schedule.ts";

const key = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
const address = z.email().transform((v) => v.toLowerCase());
const target = z.strictObject({
  contact: key.nullable(),
  recipient: address,
  zone: z
    .string()
    .min(1)
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
  subject: z.string().trim().min(1).max(320),
  // The day the test contact was enrolled; email 1 may not go out earlier.
  plannedDay: z.iso.date(),
  // The exact packet URL expected in email 1. The report says whether Apollo
  // delivered it unchanged (not rewritten for click tracking).
  packetLink: z.url().optional(),
  scenario: z.enum([
    "calendar",
    "negative",
    "reply",
    "colleague",
    "out-of-office",
    "bounce",
    "kill",
    "stage",
    "opt-out",
  ]),
  expectedStage: key.optional(),
});
export const observationPlan = z
  .strictObject({
    team: key,
    user: key,
    sequence: key,
    sequenceName: z
      .string()
      .trim()
      .min(5)
      .max(150)
      .regex(/\btest\b/i),
    label: key,
    mailbox: key,
    sender: address,
    controlledInboxes: z.literal(true),
    test: z.literal(true),
    hourlyRequests: z.number().int().min(6).max(600),
    holidays: z.array(z.iso.date()).max(40).default([]),
    targets: z.array(target).min(1).max(100),
  })
  .superRefine((plan, ctx) => {
    const ids = plan.targets.map((t) => t.contact).filter(Boolean);
    if (
      new Set(plan.targets.map((t) => t.recipient)).size !== plan.targets.length ||
      new Set(ids).size !== ids.length ||
      plan.targets.some(
        (t) => (!t.contact && t.scenario !== "negative") || (t.scenario === "stage" && !t.expectedStage),
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Use one record per controlled inbox and identify each test contact.",
      });
    }
  });
export type ObservationPlan = z.infer<typeof observationPlan>;

function reviewTarget(
  plan: ObservationPlan,
  t: ObservationPlan["targets"][number],
  contact: ApiObject | undefined,
  events: ApiObject[],
) {
  const expected = {
    to: t.recipient,
    from: plan.sender,
    zone: t.zone,
    messages: [{ subject: t.subject }, { subject: "" }],
  };
  const state = contact && campaignStatus(contact, plan);
  const completed = events.filter(
    (m) =>
      moment(m.completed_at) &&
      !m.failed_at &&
      !["not_sent", "failed", "scheduled", "drafted"].includes(str(m.status)),
  );
  const threads = new Set(completed.map((e) => str(e.provider_thread_id)).filter(Boolean));
  const scheduled = events.filter(
    (m) =>
      moment(m.due_at) &&
      !m.completed_at &&
      !m.failed_at &&
      ["scheduled", "pending", "queued"].includes(str(m.status)),
  );
  const delivered = completed
    .map((m) => {
      const at = moment(m.completed_at)!;
      const local = localClock(new Date(at), t.zone);
      return {
        step: Number(m.campaign_position) || null,
        at,
        localDay: local.day,
        localHour: local.hour,
        holiday: local.weekday && !isBusinessDay(local.day, plan.holidays),
        attachments: Array.isArray(m.attachment_ids) ? m.attachment_ids.length : null,
        threadPresent: !!m.provider_thread_id,
      };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const replies = events
    .filter((m) => m.replied === true)
    .map((m) => ({ at: moment(m.replied_at), kind: replyKind(m.reply_class, m.reply_body) }));
  const mismatch = dispatchMismatch(events, plan, expected, t.plannedDay, plan.holidays);
  const conflicts: string[] = [];
  if (mismatch) conflicts.push(mismatch);
  if (t.scenario === "negative" && (state || scheduled.length || delivered.length))
    conflicts.push("A blocked test received sequence activity.");
  if (t.scenario === "kill" && (scheduled.length || delivered.length))
    conflicts.push("A test message still appears queued or sent.");
  if (
    ["reply", "colleague", "out-of-office", "bounce", "opt-out"].includes(t.scenario) &&
    delivered.some((item) => (item.step ?? 0) > 1)
  )
    conflicts.push("A later step was sent in a stop scenario.");
  if (
    events.some(
      (m) =>
        m.enable_tracking === true ||
        m.enable_click_tracking === true ||
        m.enable_open_tracking === true ||
        list(m.cc_emails).length ||
        list(m.bcc_emails).length ||
        list(m.recipients).length > 1,
    )
  )
    conflicts.push("Tracking or extra recipients appeared.");
  const linkIntact = t.packetLink
    ? completed.some(
        (e) =>
          e.campaign_position === 1 && str(e.body_html).replaceAll("&amp;", "&").includes(t.packetLink!),
      )
    : null;
  if (linkIntact === false) conflicts.push("Email 1 is missing the packet link or Apollo rewrote it.");
  const status = state ? statusCode(state.status) : "absent";
  if (t.scenario === "out-of-office" && state?.auto_unpause_at)
    conflicts.push("An automatic return is set on an out-of-office contact.");
  return {
    scenario: t.scenario,
    present: !!contact,
    verified: contact?.email_status === "verified",
    status,
    stageMatched: t.expectedStage ? contact?.contact_stage_id === t.expectedStage : null,
    scheduled: scheduled.length,
    delivered,
    replies,
    bounce: events.some(
      (m) => m.bounce === true || m.bounce === "hard" || /hard.?bounce/i.test(str(m.failure_reason)),
    ),
    optedOut: contact?.email_unsubscribed === true || replies.some((r) => r.kind === "opt_out"),
    sameThread:
      completed.length > 1 && completed.every((e) => !!e.provider_thread_id) ? threads.size === 1 : null,
    noAttachments:
      completed.length > 0 &&
      completed.every((e) => !Array.isArray(e.attachment_ids) || e.attachment_ids.length === 0),
    linkIntact,
    trackingConfirmedOff: completed.length > 0 && completed.every((e) => e.enable_tracking === false),
    conflicts,
  };
}

export async function observe(plan: ObservationPlan, read: Transport, now: () => Date = () => new Date()) {
  const p = observationPlan.parse(plan);
  const identity = await read("GET", "/users/api_profile");
  check(identity.id === p.user && identity.team_id === p.team, "Use the verified MECG test identity.");
  const campaigns = await read("POST", "/emailer_campaigns/search", {
    params: { q_name: p.sequenceName, page: 1, per_page: 100 },
  });
  const sequence = list(campaigns.emailer_campaigns).find(
    (c) => c.id === p.sequence && c.name === p.sequenceName && c.user_id === p.user,
  );
  check(sequence, "The named controlled sequence was not found on the approved account.");
  const mailboxes = await read("GET", "/email_accounts");
  check(
    list(mailboxes.email_accounts).some(
      (a) => a.id === p.mailbox && a.user_id === p.user && str(a.email).toLowerCase() === p.sender,
    ),
    "The test sending account does not match the pinned mailbox.",
  );
  const contacts = await providerPages("contacts", (page) =>
    read("POST", "/contacts/search", { data: { contact_label_ids: [p.label], page, per_page: 100 } }),
  );
  const index = new Map(p.targets.map((t) => [t.contact, t]));
  const outside = "The test feed contains an unexpected identity or recipient. No receipt was exported.";
  for (const contact of contacts) {
    const target = index.get(str(contact.id));
    check(
      target &&
        str(contact.email).toLowerCase() === target.recipient &&
        Array.isArray(contact.label_ids) &&
        contact.label_ids.includes(p.label),
      outside,
    );
  }
  const messages = await providerPages("emailer_messages", (page) =>
    read("GET", "/emailer_messages/search", {
      params: { "emailer_campaign_ids[]": [p.sequence], page, per_page: 100 },
    }),
  );
  for (const message of messages) {
    const target = index.get(str(message.contact_id));
    check(
      target &&
        message.emailer_campaign_id === p.sequence &&
        str(message.to_email).toLowerCase() === target.recipient &&
        message.email_account_id === p.mailbox,
      outside,
    );
  }
  const rows = p.targets.map((t, i) => ({
    index: i + 1,
    ...reviewTarget(
      p,
      t,
      contacts.find((c) => c.id === t.contact),
      messages.filter((m) => m.contact_id === t.contact),
    ),
  }));
  const momentNow = now().toISOString();
  return {
    observedAt: momentNow,
    source: "Read-only Apollo test observation",
    test: true,
    automaticallyCertified: false,
    note: "Compare these observations with the original inbox, sequence, dashboard, alert times and attachments. Absence from a feed is insufficient evidence.",
    planDigest: digest(p),
    sequenceActive: typeof sequence.active === "boolean" ? sequence.active : null,
    revision: moment(sequence.updated_at),
    conflicts: rows.reduce((n, v) => n + v.conflicts.length, 0),
    rows,
  };
}
