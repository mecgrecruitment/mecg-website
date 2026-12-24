// Contract double, deliberately not a reproduction of Apollo's scheduler.
// The virtual clock models the outcomes required by the W27 test plan.
import {
  apollo,
  ApolloFailure,
  list,
  str,
  object,
  type ApolloSettings,
  type ApiObject,
  type Transport,
} from "../../../src/lib/outreach/apollo.ts";
import { digest } from "../../../src/lib/outreach/database.ts";
import { variableNames } from "../../../src/lib/outreach/mail.ts";
import { humanStages, type Lead } from "../../../src/lib/outreach/policy.ts";
import { plannedDates, localClock, allowedTime } from "../../../src/lib/outreach/schedule.ts";
import { sender } from "./synthetic.ts";
export function testSettings(): ApolloSettings {
  return {
    team: "test-team",
    user: "test-user",
    mailbox: "test-mailbox",
    sequence: "test-sequence",
    sequenceName: "MECG W27 test",
    label: "test-label",
    labelNames: ["test"],
    schedule: "test-schedule",
    ruleset: "test-rules",
    fields: Object.fromEntries(variableNames.map((n) => [n, "field-" + n])) as ApolloSettings["fields"],
    stageIds: Object.fromEntries(
      [...humanStages, "Replied"].map((n) => [n, n.replaceAll(" ", "_")]),
    ) as ApolloSettings["stageIds"],
    accountReplyStopCode: "stop",
    threadUrl: "https://app.apollo.io/#/test/{thread}",
    test: true,
    dateMode: "verified-pause",
    firstStep: "manual_email",
    casesPerTemplate: 2,
    templateHash: digest(0),
    contractHash: digest(1),
    contactLimit: 50,
    hourlyRequests: 600,
    maxOrgCredits: 1,
    maxPersonCredits: 1,
    creditType: "lead_credit",
    proof: {
      apiEntitlement: digest(2),
      mailbox: digest(3),
      manualAttachment: digest(4),
      holidaySchedule: digest(5),
      replyAndStop: digest(6),
      noTracking: digest(7),
      alerts: digest(8),
      clientRegister: digest(9),
      packets: digest(10),
    },
  };
}
export function simulator() {
  const s = testSettings();
  const calls: { method: string; path: string; params: ApiObject; body: ApiObject }[] = [];
  const contacts: ApiObject[] = [],
    messages: ApiObject[] = [],
    tasks: ApiObject[] = [],
    drafts: ApiObject[] = [];
  const events = new Map<string, ApiObject[]>();
  const sequence = {
    id: s.sequence,
    user_id: s.user,
    name: s.sequenceName,
    archived: false,
    emailer_schedule_id: s.schedule,
    sequence_ruleset_id: s.ruleset,
    num_steps: 3,
    mark_finished_if_reply: true,
    mark_paused_if_ooo: true,
    mark_finished_if_click: false,
    same_account_reply_policy_cd: s.accountReplyStopCode,
    max_emails_per_day: 50,
    cc_emails: [],
    bcc_emails: [],
    sequence_by_exact_daytime: false,
    active: true,
  };
  const data = {
    revoked: false,
    now: "2026-12-23T13:30:00.000Z",
    used: 0,
    organization: {} as ApiObject,
    people: [] as ApiObject[],
    person: {} as ApiObject,
  };
  const contact = (id: unknown) => contacts.find((c) => c.id === id);
  const status = (c: ApiObject) => list(c.contact_campaign_statuses)[0];
  const handler: Transport = async (method, path, options = {}) => {
    const params = options.params ?? {},
      body = options.data ?? {};
    calls.push({ method, path, body, params });
    if (data.revoked) throw new ApolloFailure(401);
    const ids = params["contact_ids[]"] as string[] | undefined;
    switch (path) {
      case "/users/api_profile":
        return { team_id: s.team, id: s.user };
      case "/emailer_campaigns/search":
        return { emailer_campaigns: [sequence] };
      case "/emailer_schedules":
        return {
          emailer_schedules: [
            {
              id: s.schedule,
              use_contacts_time_zone: true,
              skip_holidays: true,
              schedule_hash: Object.fromEntries(
                ["monday", "tuesday", "wednesday", "thursday", "friday"].map((k) => [k, [[8, 11]]]),
              ),
            },
          ],
        };
      case "/email_accounts":
        return {
          email_accounts: [
            { id: s.mailbox, user_id: s.user, active: true, email: sender.email, email_daily_threshold: 50 },
          ],
        };
      case "/typed_custom_fields":
        return { typed_custom_fields: Object.entries(s.fields).map(([name, id]) => ({ name, id })) };
      case "/contact_stages":
        return { contact_stages: Object.entries(s.stageIds).map(([name, id]) => ({ id, name })) };
      case "/usage_stats/credit_usage_stats":
        return {
          current_credit_cycle: "synthetic",
          credit_usage_stats: { lead_credit: { consumed: data.used, left_over: 100 - data.used } },
        };
      case "/contacts/search":
        return { contacts: body.q_keywords ? contacts.filter((c) => c.email === body.q_keywords) : contacts };
      case "/emailer_messages/search":
        return {
          emailer_messages: params["emailer_message_stats[]"]
            ? drafts.filter((d) => d.status === "drafted")
            : messages,
        };
      case "/emailer_messages": {
        const known = body.outreach_task_id
          ? drafts.find((d) => d.task === body.outreach_task_id)
          : drafts.find(
              (d) =>
                !d.task &&
                d.contact_id === body.contact_id &&
                d.status === "drafted" &&
                d.subject === body.subject,
            );
        if (known) return { emailer_message: known };
        const to = list(body.recipients);
        const draft: ApiObject = {
          id: body.outreach_task_id
            ? "draft-" + str(body.contact_id)
            : "followup-" + str(body.contact_id) + "-" + drafts.length,
          task: body.outreach_task_id ?? null,
          provider_thread_id: body.provider_thread_id ?? null,
          in_reply_to_emailer_message_id: body.in_reply_to_emailer_message_id ?? null,
          status: "drafted",
          contact_id: body.contact_id,
          email_account_id: s.mailbox,
          from_email: sender.email,
          to_email: to[0]?.email,
          recipients: to,
          cc_emails: [],
          bcc_emails: [],
          subject: body.subject,
          body_html: "<html><head></head><body><div>" + str(body.body_html) + "</div></body></html>",
          enable_tracking: body.enable_tracking,
          attachment_ids: [],
        };
        drafts.push(draft);
        return { emailer_message: draft };
      }
      case "/emailer_messages/email_send_status": {
        const d = drafts.find((m) => m.id === body.id);
        if (!d) throw new ApolloFailure(404);
        return {
          id: d.id,
          status: d.status,
          completed_at: d.completed_at,
          failure_reason: d.failure_reason,
        };
      }
      case "/tasks/search":
        return { tasks };
      case "/emailer_campaigns/activity_feed":
        return { contact_id: body.contact_id, events: events.get(str(body.contact_id)) ?? [] };
      case "/contacts/update_stages": {
        const selected = contacts.filter((c) => ids?.includes(str(c.id)));
        for (const c of selected) c.contact_stage_id = params.contact_stage_id;
        return { contacts: selected };
      }
      case "/emailer_campaigns/remove_or_stop_contact_ids": {
        for (const c of contacts.filter((c) => ids?.includes(str(c.id))))
          Object.assign(status(c), {
            status: params.mode === "mark_as_finished" ? "finished" : "paused",
            auto_unpause_at: null,
          });
        return { entity_progress_job: { id: "synthetic-stop" } };
      }
      case "/emailer_campaigns/" + s.sequence + "/abort":
        sequence.active = false;
        return { emailer_campaign: sequence };
      case "/emailer_campaigns/" + s.sequence + "/add_contact_ids": {
        const id = ids?.[0],
          c = contact(id);
        if (
          !c ||
          c.email_status !== "verified" ||
          contacts.some((x) => x.account_id === c.account_id && status(x))
        )
          return { contacts: [], skipped_contact_ids: [id] };
        c.contact_campaign_statuses = [
          {
            id: "sub-" + id,
            emailer_campaign_id: s.sequence,
            status: params.status ?? "active",
            send_email_from_email_account_id: s.mailbox,
            auto_unpause_at: params.auto_unpause_at ?? null,
          },
        ];
        tasks.push({
          id: "task-" + id,
          type: "outreach_manual_email",
          contact_id: id,
          emailer_campaign_id: s.sequence,
          status: "scheduled",
          completed_at: null,
          skipped_at: null,
        });
        return { contacts: [c], skipped_contact_ids: [] };
      }
      case "/contacts": {
        const known = contacts.find((c) => c.email === body.email);
        if (known) return { contact: known };
        const c = {
          ...body,
          id: "test-" + contacts.length,
          account_id: "company-" + body.organization_name,
          email_status: "verified",
        };
        contacts.push(c);
        return { contact: c };
      }
      case "/organizations/enrich":
        data.used++;
        return { organization: data.organization };
      case "/mixed_people/api_search":
        return { people: data.people };
      case "/people/match":
        data.used++;
        return { person: data.person };
    }
    if (path.endsWith("/send_now")) {
      const d = drafts.find((m) => path.split("/").at(-2) === m.id);
      if (!d || d.status !== "drafted") throw new ApolloFailure(422);
      Object.assign(d, { status: "completed", completed_at: data.now });
      const task = d.task ? tasks.find((t) => t.id === d.task) : null;
      if (task) Object.assign(task, { status: "completed", completed_at: data.now });
      messages.push({
        ...d,
        emailer_campaign_id: s.sequence,
        campaign_position: task ? 1 : 2,
        provider_thread_id: str(d.provider_thread_id) || "thread-" + str(d.contact_id),
        account_id: contact(d.contact_id)?.account_id,
      });
      return { emailer_message: d };
    }
    if (path.startsWith("/contacts/")) {
      const c = contact(path.split("/").at(-1));
      if (!c) throw new ApolloFailure(404);
      if (method === "PATCH") Object.assign(c, body);
      return { contact: c };
    }
    throw Error("Unknown test provider operation");
  };
  function record(c: Lead, custom: Record<string, string> = {}, active = true) {
    const id = "api-" + c.id;
    const remote: ApiObject = {
      id,
      account_id: "acct-" + c.id,
      first_name: c.contact?.first,
      last_name: c.contact?.last,
      title: c.contact?.title,
      email: c.contact?.address,
      email_status: c.contact?.status,
      email_unsubscribed: false,
      label_ids: [s.label],
      typed_custom_fields: Object.fromEntries(
        Object.entries(custom).map(([k, v]) => [s.fields[k as keyof typeof s.fields], v]),
      ),
      contact_campaign_statuses: active
        ? [
            {
              id: "run-" + c.id,
              status: "active",
              emailer_campaign_id: s.sequence,
              send_email_from_email_account_id: s.mailbox,
              current_step_position: 1,
            },
          ]
        : [],
    };
    contacts.push(remote);
    return remote;
  }
  function deliver(at: string) {
    const instant = new Date(at),
      zone = "America/Detroit",
      day = localClock(instant, zone).day;
    const step = plannedDates("2026-12-23").indexOf(day) + 1;
    if (!sequence.active || !step || !allowedTime(instant, zone)) return;
    for (const c of contacts) {
      const enrollment = status(c);
      if (
        enrollment?.status === "paused" &&
        enrollment.auto_unpause_at &&
        new Date(str(enrollment.auto_unpause_at)) <= instant
      )
        enrollment.status = "active";
      if (enrollment?.status !== "active") continue;
      if (messages.filter((m) => m.contact_id === c.id).length !== step - 1) continue;
      messages.push({
        id: "msg-" + c.id + "-" + step,
        status: "delivered",
        completed_at: at,
        emailer_campaign_id: s.sequence,
        campaign_position: step,
        provider_thread_id: "thread-" + c.id,
        contact_id: c.id,
        account_id: c.account_id,
        attachment_ids: step === 1 ? ["synthetic-pdf"] : [],
        enable_tracking: false,
      });
      enrollment.current_step_position = step;
    }
  }
  function respond(c: ApiObject, kind: string, at: string, colleague = false) {
    const email = messages.find((m) => m.contact_id === c.id)!;
    const m: ApiObject = colleague
      ? { ...email, id: "other-" + c.id, contact_id: "colleague-" + c.id }
      : email;
    if (colleague) messages.push(m);
    m.replied = true;
    m.reply_class = kind;
    m.replied_at = at;
    if (kind === "out_of_office") Object.assign(status(c), { status: "paused", auto_unpause_at: null });
    if (kind === "unsubscribe") c.email_unsubscribed = true;
    if (!colleague)
      events.set(str(c.id), [
        {
          type: "replied",
          occurred_at: at,
          sequence_id: s.sequence,
          step_position: 1,
          emailer_message_id: m.id,
        },
      ]);
  }
  return {
    api: apollo(s, handler),
    record,
    respond,
    deliver,
    s,
    status,
    sequence,
    calls,
    messages,
    tasks,
    drafts,
    contacts,
    events,
    data,
    handler,
    object,
  };
}
