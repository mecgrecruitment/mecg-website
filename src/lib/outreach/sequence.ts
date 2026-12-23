import { z } from "zod";
import { check } from "./contract.ts";
import { templates, type Sender } from "./mail.ts";
import { digest } from "./database.ts";
import { postalAddress } from "./links.ts";
import type { ApolloSettings } from "./apollo.ts";

const tokens = [
  "first_name",
  "prospect_name",
  "personal_line",
  "case_line_1",
  "case_line_2",
  "project_idea",
  "service_line_phrase",
  "packet_link",
  "signer_name",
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
// One automatic email, sent as soon as the schedule opens after enrollment.
// The packet is a merge-field link, so it carries no attachment.
export function sequenceDraft(
  s: Pick<ApolloSettings, "sequenceName" | "schedule" | "ruleset" | "user" | "labelNames" | "casesPerTemplate">,
  sender: Sender,
  fields: Tokens,
) {
  tokenSchema.parse(fields);
  const postal = postalAddress();
  check(postal, "Set the mailing address for the email footer.");
  check(new Set(Object.values(fields)).size === tokens.length, "Each variable needs a distinct Apollo tag.");
  const mail = templates(
    { ...fields, case_line_2: s.casesPerTemplate === 1 ? "" : fields.case_line_2 },
    // Each company has its own signer, so the name is a merge field too.
    { ...sender, name: fields.signer_name },
    fields.first_name,
    "link",
    postal,
  );
  const steps = mail.map((step) => ({
    type: "auto_email",
    wait_time: 0,
    wait_mode: "day",
    max_emails_per_day: 50,
    emailer_touches: [
      {
        type: "new_thread",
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
    sequence_by_exact_daytime: false,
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
  zones: z.array(z.string().min(1).max(80)).min(1),
  approvalDate: z.iso.date(),
  scheduledTraffic: z.number().int().min(0).max(50),
  verifiedSequenceUpdatedAt: z.iso.datetime({ offset: true }).optional(),
});
export type SequenceContract = z.infer<typeof contractSchema>;
export function checkContract(s: ApolloSettings, contract: SequenceContract, sender: Sender, zone: string) {
  const spec = contractSchema.parse(contract);
  check(
    digest(spec) === s.contractHash && spec.zones.includes(zone),
    "The verified time-zone or mailbox contract changed.",
  );
  const draft = sequenceDraft(s, sender, spec.tokens);
  check(digest(draft) === s.templateHash, "Apollo templates require a new proof.");
  return draft;
}
