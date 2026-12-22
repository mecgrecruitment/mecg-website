import { z } from "zod";
import { variableNames } from "./mail.ts";
import { check } from "./contract.ts";
import { humanStages } from "./policy.ts";
import { digest } from "./database.ts";

// This client can send only a draft it created for an approved company. It has
// no reply, browser, or arbitrary URL operation.
// The worker is provisioned with its own restricted key. No response body,
// recipient, raw URL, token, or generated request is put into an error message.
const key = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
const sha = z.string().regex(/^[0-9a-f]{64}$/);
export const manifestSchema = z
  .strictObject({
    team: key,
    user: key,
    mailbox: key,
    sequence: key,
    sequenceName: z.string().min(1).max(150),
    label: key,
    schedule: key,
    ruleset: key,
    labelNames: z.array(z.string().trim().min(1).max(64)).min(1),
    fields: z.record(z.enum(variableNames), key),
    stageIds: z.record(z.enum([...humanStages, "Replied"]), key),
    accountReplyStopCode: z.union([z.string().min(1), z.number().int()]),
    threadUrl: z.string().refine((x) => {
      try {
        const u = new URL(x);
        return u.origin === "https://app.apollo.io" && !u.username && !u.password && x.includes("{thread}");
      } catch {
        return false;
      }
    }),
    test: z.boolean(),
    dateMode: z.enum(["verified-pause", "verified-exact"]),
    firstStep: z.literal("manual_email"),
    // Only the private account binding can designate the actual sender as
    // the approver. An unbound or delegated sender retains both confirmations.
    senderApproverId: z.uuid().optional(),
    casesPerTemplate: z.union([z.literal(1), z.literal(2)]),
    templateHash: sha,
    contractHash: sha,
    contactLimit: z.number().int().min(1).max(50),
    hourlyRequests: z.number().int().min(6).max(600),
    maxOrgCredits: z.number().int().min(0).max(100),
    maxPersonCredits: z.number().int().min(1).max(100),
    creditType: key,
    proof: z.strictObject({
      apiEntitlement: sha,
      mailbox: sha,
      approverMailbox: sha.optional(),
      manualAttachment: sha,
      holidaySchedule: sha,
      replyAndStop: sha,
      noTracking: sha,
      alerts: sha,
      clientRegister: sha,
      packets: sha,
    }),
  })
  .superRefine((m, ctx) => {
    if (!!m.senderApproverId !== !!m.proof.approverMailbox)
      ctx.addIssue({
        code: "custom",
        message: "Provide separate proof tying this sending mailbox to the designated approver.",
      });
    for (const record of [m.fields, m.stageIds])
      if (new Set(Object.values(record)).size !== Object.keys(record).length)
        ctx.addIssue({ code: "custom", message: "IDs must be distinct." });
    if (new Set(Object.values(m.proof)).size !== Object.keys(m.proof).length)
      ctx.addIssue({ code: "custom", message: "Identify the distinct verification artifacts." });
    if (!m.test && m.sequenceName !== "MECG W27 Outreach")
      ctx.addIssue({ code: "custom", message: "Check the live sequence name." });
    if (m.test && !/test/i.test(m.sequenceName))
      ctx.addIssue({ code: "custom", message: "Use a separate test sequence." });
  });
export type ApolloSettings = z.infer<typeof manifestSchema>;
export type ApiObject = Record<string, unknown>;
export const object = (value: unknown): ApiObject =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as ApiObject) : {};
export const list = (value: unknown) => (Array.isArray(value) ? value.map(object) : []);
export const str = (value: unknown) => (typeof value === "string" ? value : "");
export const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
export function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}
const pathId = (value: string) => key.parse(value);
type Query = Record<string, string | number | boolean | (string | number)[]>;
type Options = { params?: Query; data?: ApiObject; write?: boolean; signal?: AbortSignal };
export class ApolloFailure extends Error {
  status: number;
  ambiguous: boolean;
  constructor(status: number, ambiguous = false) {
    super(
      status === 401 || status === 403
        ? "Apollo denied access. Check the scoped key and plan."
        : status === 429
          ? "Apollo request limit reached."
          : status === 0
            ? "Apollo was unreachable."
            : "Apollo returned an unexpected response (" + status + ").",
    );
    this.status = status;
    this.ambiguous = ambiguous;
  }
}
export type Transport = (
  method: "GET" | "POST" | "PATCH",
  path: string,
  options?: Options,
) => Promise<ApiObject>;
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export function transport(
  apiKey: string,
  hourly: number,
  fetcher: typeof fetch = fetch,
  wait = delay,
): Transport {
  check(
    apiKey.length > 10 && hourly > 0 && hourly <= 600,
    "A restricted Apollo key and rate limit are required.",
  );
  let next = 0;
  return async (method, path, options = {}) => {
    check(/^\/[a-z0-9_/-]+$/i.test(path), "Invalid provider path.");
    const url = new URL("https://api.apollo.io/api/v1" + path);
    for (const [k, v] of Object.entries(options.params ?? {}))
      for (const val of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(val));
    for (let attempt = 0; attempt < 4; attempt++) {
      const remaining = next - Date.now();
      if (remaining > 0) await wait(remaining);
      next = Date.now() + Math.ceil(3600000 / hourly);
      let response: Response;
      try {
        response = await fetcher(url, {
          method,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-Api-Key": apiKey,
            "Cache-Control": "no-store",
          },
          body: options.data === undefined ? undefined : JSON.stringify(options.data),
          redirect: "error",
          cache: "no-store",
          signal: options.signal ?? AbortSignal.timeout(25000),
        });
      } catch {
        if (options.write || attempt === 3) throw new ApolloFailure(0, !!options.write);
        await wait(1000 * 2 ** attempt);
        continue;
      }
      const retry = response.status === 429 || (!options.write && response.status >= 500);
      if (retry && attempt < 3) {
        const retryAfter = response.headers.get("retry-after");
        const seconds =
          retryAfter == null
            ? 0
            : /^\d+$/.test(retryAfter)
              ? Number(retryAfter)
              : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000);
        if (seconds > 120) throw new ApolloFailure(response.status);
        await response.body?.cancel();
        await wait(Math.max(1000 * 2 ** attempt, (seconds || 0) * 1000));
        continue;
      }
      if (!response.ok) throw new ApolloFailure(response.status, !!options.write && response.status >= 500);
      try {
        const raw = await response.json();
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.error) throw Error();
        return raw as ApiObject;
      } catch {
        throw new ApolloFailure(502, !!options.write);
      }
    }
    throw new ApolloFailure(0);
  };
}
export function threadLink(settings: ApolloSettings, id: unknown) {
  return typeof id === "string" && id.length
    ? settings.threadUrl.replace("{thread}", encodeURIComponent(id))
    : undefined;
}
export type Credits = { remaining: number | null; consumed: number | null; cycle: string };
export async function providerPages(field: string, call: (page: number) => Promise<ApiObject>) {
  const output: ApiObject[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 100; page++) {
    const result = await call(page);
    check(
      Array.isArray(result[field]) && result.partial_results_only !== true,
      "Apollo returned an incomplete " + field + " page.",
    );
    const batch = list(result[field]);
    for (const row of batch) {
      const id = str(row.id);
      check(id && !seen.has(id), "Duplicate or missing provider ID. Restart this run.");
      seen.add(id);
      output.push(row);
    }
    const pagination = object(result.pagination);
    const count = num(pagination.total_pages);
    if (count !== null ? page >= count : batch.length < 100) return output;
  }
  throw new ApolloFailure(413);
}
export function apollo(settings: ApolloSettings, request: Transport) {
  const s = settings;
  const api = {
    settings: s,
    async identity() {
      const profile = await request("GET", "/users/api_profile");
      check(profile.team_id === s.team && profile.id === s.user, "Apollo user or MECG team mismatch.");
    },
    async credits(): Promise<Credits> {
      const result = await request("POST", "/usage_stats/credit_usage_stats");
      const value = object(object(result.credit_usage_stats)[s.creditType]);
      return {
        remaining: num(value.left_over),
        consumed: num(value.consumed),
        cycle: digest(result.current_credit_cycle),
      };
    },
    async sequence() {
      const result = await request("POST", "/emailer_campaigns/search", {
        params: { q_name: s.sequenceName, page: 1, per_page: 100 },
      });
      const campaign = list(result.emailer_campaigns).find(
        (r) => r.id === s.sequence && r.name === s.sequenceName,
      );
      check(campaign, "The configured sequence was not found in this Apollo account.");
      return campaign;
    },
    async preflight(address: string) {
      await api.identity();
      const campaign = await api.sequence();
      check(
        campaign.archived === false &&
          campaign.user_id === s.user &&
          campaign.emailer_schedule_id === s.schedule &&
          campaign.sequence_ruleset_id === s.ruleset &&
          campaign.num_steps === 3 &&
          campaign.mark_finished_if_reply === true &&
          campaign.mark_paused_if_ooo === true &&
          campaign.mark_finished_if_click === false &&
          campaign.same_account_reply_policy_cd === s.accountReplyStopCode &&
          campaign.max_emails_per_day === 50 &&
          (campaign.cc_emails == null || (Array.isArray(campaign.cc_emails) && !campaign.cc_emails.length)) &&
          (campaign.bcc_emails == null ||
            (Array.isArray(campaign.bcc_emails) && !campaign.bcc_emails.length)) &&
          campaign.sequence_by_exact_daytime === (s.dateMode === "verified-exact"),
        "Apollo sequence rules differ from the verified settings.",
      );
      const { emailer_schedules } = await request("GET", "/emailer_schedules");
      const schedule = list(emailer_schedules).find((r) => r.id === s.schedule);
      const windows = Object.fromEntries(
        ["monday", "tuesday", "wednesday", "thursday", "friday"].map((k) => [k, [[8, 11]]]),
      );
      check(
        schedule?.use_contacts_time_zone === true &&
          schedule.skip_holidays === true &&
          digest(schedule.schedule_hash) === digest(windows),
        "Check local time, weekdays and holidays in Apollo.",
      );
      const mailbox = list((await request("GET", "/email_accounts")).email_accounts).find(
        (a) => a.id === s.mailbox,
      );
      check(
        mailbox?.active === true &&
          mailbox.user_id === s.user &&
          str(mailbox.email).toLowerCase() === address.toLowerCase() &&
          !mailbox.revoked_at &&
          !!num(mailbox.email_daily_threshold) &&
          Number(mailbox.email_daily_threshold) <= 50,
        "Check the MECG sending mailbox and its daily cap.",
      );
      const fields = list((await request("GET", "/typed_custom_fields")).typed_custom_fields);
      for (const [name, id] of Object.entries(s.fields))
        check(
          fields.some((f) => f.id === id && f.name === name && !f.is_readonly_mapped_crm_field),
          "Check Apollo custom field " + name + ".",
        );
      const stages = list((await request("GET", "/contact_stages")).contact_stages);
      for (const [name, id] of Object.entries(s.stageIds))
        check(
          stages.some((f) => f.id === id && f.name === name),
          "Check Apollo stage " + name + ".",
        );
      return campaign;
    },
    contacts: (search?: string) =>
      providerPages("contacts", (page) =>
        request("POST", "/contacts/search", {
          data: {
            ...(search ? { q_keywords: search } : { contact_label_ids: [s.label] }),
            page,
            per_page: 100,
          },
        }),
      ),
    messages: () =>
      providerPages("emailer_messages", (page) =>
        request("GET", "/emailer_messages/search", {
          params: { "emailer_campaign_ids[]": [s.sequence], page, per_page: 100 },
        }),
      ),
    tasks: () =>
      providerPages("tasks", (page) => request("POST", "/tasks/search", { params: { page, per_page: 100 } })),
    async events(contact: string) {
      const res = await request("POST", "/emailer_campaigns/activity_feed", {
        data: { contact_id: pathId(contact), sequence_id: s.sequence, per_page: 100 },
      });
      check(res.contact_id === contact && Array.isArray(res.events), "Incomplete Apollo activity feed.");
      return list(res.events);
    },
    // Draft, send and status are Apollo's documented one-off email endpoints.
    // Linking the sequence task makes a repeated draft request return the same
    // message, and Apollo refuses to send one message twice.
    async draft(input: { contact: string; task: string; to: string; subject: string; html: string }) {
      const result = await request("POST", "/emailer_messages", {
        data: {
          contact_id: pathId(input.contact),
          outreach_task_id: pathId(input.task),
          subject: input.subject,
          body_html: input.html,
          recipients: [
            {
              email: input.to,
              contact_id: input.contact,
              recipient_type_cd: "to",
            },
          ],
          enable_tracking: false,
        },
        write: true,
      });
      const message = object(result.emailer_message);
      check(!!str(message.id), "Apollo did not return the email draft.");
      return message;
    },
    async draftFollowUp(input: {
      contact: string;
      to: string;
      subject: string;
      html: string;
      threadId?: string | null;
      inReplyTo?: string | null;
    }) {
      const data: ApiObject = {
        contact_id: pathId(input.contact),
        subject: input.subject,
        body_html: input.html,
        recipients: [
          {
            email: input.to,
            contact_id: input.contact,
            recipient_type_cd: "to",
          },
        ],
        enable_tracking: false,
      };
      if (input.threadId) data.provider_thread_id = input.threadId;
      if (input.inReplyTo) data.in_reply_to_emailer_message_id = input.inReplyTo;
      const result = await request("POST", "/emailer_messages", { data, write: true });
      const message = object(result.emailer_message);
      check(!!str(message.id), "Apollo did not return the follow-up draft.");
      return message;
    },
    drafts: () =>
      providerPages("emailer_messages", (page) =>
        request("GET", "/emailer_messages/search", {
          params: {
            "emailer_message_stats[]": ["drafted"],
            page,
            per_page: 100,
          },
        }),
      ),
    async sendNow(id: string) {
      const result = await request("POST", "/emailer_messages/" + pathId(id) + "/send_now", {
        data: {},
        write: true,
      });
      check(object(result.emailer_message).id === id, "Apollo did not acknowledge this email.");
    },
    async sendStatus(id: string) {
      const result = await request("POST", "/emailer_messages/email_send_status", {
        data: { id: pathId(id) },
      });
      check(result.id === id, "Apollo returned the status of a different email.");
      return result;
    },
    async contact(id: string) {
      return object((await request("GET", "/contacts/" + pathId(id))).contact);
    },
    async saveContact(data: ApiObject, id?: string) {
      const body = id ? data : { ...data, run_dedupe: true };
      const r = await request(id ? "PATCH" : "POST", id ? "/contacts/" + pathId(id) : "/contacts", {
        data: body,
        write: true,
      });
      const contact = object(r.contact);
      check(!!str(contact.id) && (!id || contact.id === id), "Apollo did not return the expected contact.");
      return contact;
    },
    async enroll(id: string, pausedUntil?: string) {
      const params: Query = {
        emailer_campaign_id: s.sequence,
        "contact_ids[]": [pathId(id)],
        send_email_from_email_account_id: s.mailbox,
        sequence_no_email: false,
        sequence_unverified_email: false,
        sequence_job_change: false,
        sequence_active_in_other_campaigns: false,
        sequence_finished_in_other_campaigns: false,
        sequence_same_company_in_same_campaign: false,
        contacts_without_ownership_permission: false,
        add_if_in_queue: false,
        contact_verification_skipped: false,
      };
      if (pausedUntil) {
        params.status = "paused";
        params.auto_unpause_at = pausedUntil;
      }
      const response = await request(
        "POST",
        "/emailer_campaigns/" + pathId(s.sequence) + "/add_contact_ids",
        { params, write: true },
      );
      check(
        list(response.contacts).some((c) => c.id === id) &&
          !stringList(response.skipped_contact_ids).includes(id),
        "Apollo skipped the requested enrollment. Reconcile the contact.",
      );
    },
    async stop(ids: string[], finish = false) {
      check(ids.length >= 1 && ids.length <= 100, "Choose up to 100 contacts to stop.");
      const result = await request("POST", "/emailer_campaigns/remove_or_stop_contact_ids", {
        params: {
          "emailer_campaign_ids[]": [s.sequence],
          "contact_ids[]": ids.map(pathId),
          mode: finish ? "mark_as_finished" : "stop",
        },
        write: true,
      });
      check(!!result.entity_progress_job, "The Apollo stop request was not acknowledged.");
    },
    async deactivate() {
      const response = await request("POST", "/emailer_campaigns/" + pathId(s.sequence) + "/abort", {
        write: true,
      });
      check(
        object(response.emailer_campaign).id === s.sequence &&
          object(response.emailer_campaign).active === false,
        "Apollo has not confirmed deactivation.",
      );
    },
    async stage(id: string, stage: keyof ApolloSettings["stageIds"]) {
      const result = await request("POST", "/contacts/update_stages", {
        params: { "contact_ids[]": [pathId(id)], contact_stage_id: s.stageIds[stage] },
        write: true,
      });
      check(
        list(result.contacts).some((c) => c.id === id && c.contact_stage_id === s.stageIds[stage]),
        "Apollo has not confirmed the stage change.",
      );
    },
    async organization(domain: string) {
      const result = await request("GET", "/organizations/enrich", { params: { domain }, write: true });
      return object(result.organization);
    },
    async people(domain: string, titles: string[]) {
      const result = await request("POST", "/mixed_people/api_search", {
        params: {
          "q_organization_domains_list[]": [domain],
          "person_titles[]": titles,
          include_similar_titles: false,
          "contact_email_status[]": ["verified"],
          page: 1,
          per_page: 100,
        },
      });
      return list(result.people);
    },
    async match(id: string) {
      const result = await request("POST", "/people/match", {
        params: {
          id: pathId(id),
          reveal_personal_emails: false,
          reveal_phone_number: false,
          run_waterfall_email: false,
          run_waterfall_phone: false,
        },
        write: true,
      });
      return object(result.person);
    },
  };
  return api;
}
export type Apollo = ReturnType<typeof apollo>;
