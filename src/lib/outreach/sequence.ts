import { z } from "zod";
import { check } from "./contract.ts";
import { templates, type Sender } from "./mail.ts";
import { digest } from "./database.ts";
import { allowedTime, localClock, plannedDates, returnDay } from "./schedule.ts";
import type { ApolloSettings } from "./apollo.ts";

const tokens = [
  "first_name",
  "prospect_name",
  "personal_line",
  "case_line_1",
  "case_line_2",
  "case_line_3",
  "project_idea",
  "service_line_phrase",
  "service_line_area",
] as const;
// Use the variable tags resolved by the actual Apollo workspace. Labels and
// field IDs alone do not establish that a placeholder renders correctly.
export const tokenSchema = z.record(z.enum(tokens), z.string().regex(/^\{\{[A-Za-z0-9_. -]+\}\}$/));
export type Tokens = z.infer<typeof tokenSchema>;
export function htmlText(raw: string) {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "<br>");
}
export function sequenceDraft(
  s: Pick<
    ApolloSettings,
    "sequenceName" | "schedule" | "ruleset" | "user" | "labelNames" | "casesPerTemplate" | "dateMode"
  >,
  sender: Sender,
  fields: Tokens,
  times?: string[],
) {
  tokenSchema.parse(fields);
  check(new Set(Object.values(fields)).size === tokens.length, "Each variable needs a distinct Apollo tag.");
  const exact = s.dateMode === "verified-exact";
  check(
    !exact ||
      (times?.length === 3 &&
        times.every(
          (at, i) => Number.isFinite(Date.parse(at)) && (!i || Date.parse(at) > Date.parse(times[i - 1])),
        )),
    "All three exact datetimes must be present and in order.",
  );
  const mail = templates(
    { ...fields, case_line_2: s.casesPerTemplate === 1 ? "" : fields.case_line_2 },
    sender,
    fields.first_name,
  );
  const steps = mail.map((step, i) => ({
    type: i === 0 ? "manual_email" : "auto_email",
    ...(exact ? { exact_datetime: times![i] } : { wait_time: [0, 5, 7][i], wait_mode: "day" }),
    max_emails_per_day: 50,
    emailer_touches: [
      {
        type: i ? "reply_to_thread" : "new_thread",
        status: "to_be_reviewed",
        include_signature: false,
        emailer_template: { subject: step.subject, body_html: htmlText(step.body) },
        attachment_ids: [],
      },
    ],
  }));
  return {
    name: s.sequenceName,
    active: false,
    emailer_schedule_id: s.schedule,
    sequence_ruleset_id: s.ruleset,
    user_id: s.user,
    label_names: s.labelNames,
    sequence_by_exact_daytime: exact,
    max_emails_per_day: 50,
    mark_finished_if_reply: true,
    mark_finished_if_click: false,
    mark_paused_if_ooo: true,
    create_task_if_email_open: false,
    ignore_apollo_global_email_bounce_list: false,
    emailer_steps: steps,
  };
}
export const contractSchema = z.strictObject({
  tokens: tokenSchema,
  times: z
    .array(z.iso.datetime({ offset: true }))
    .length(3)
    .optional(),
  zones: z.array(z.string().min(1).max(80)).min(1),
  approvalDate: z.iso.date(),
  scheduledTraffic: z.number().int().min(0).max(50),
  verifiedSequenceUpdatedAt: z.iso.datetime({ offset: true }).optional(),
});
export type SequenceContract = z.infer<typeof contractSchema>;
export function checkContract(
  s: ApolloSettings,
  contract: SequenceContract,
  sender: Sender,
  zone: string,
  firstDay: string,
  followUpDay?: string,
) {
  const spec = contractSchema.parse(contract);
  check(
    digest(spec) === s.contractHash && spec.zones.includes(zone),
    "The verified time-zone or mailbox contract changed.",
  );
  const draft = sequenceDraft(s, sender, spec.tokens, spec.times);
  check(digest(draft) === s.templateHash, "Apollo templates require a new proof.");
  if (s.dateMode === "verified-exact") {
    const days = plannedDates(firstDay, followUpDay);
    check(
      spec.times?.every(
        (dt, i) =>
          allowedTime(new Date(dt), zone, days[i] > returnDay ? days[i] : returnDay) &&
          localClock(new Date(dt), zone).day === days[i],
      ),
      "The exact schedule conflicts with a contact’s local window.",
    );
  }
  return draft;
}
