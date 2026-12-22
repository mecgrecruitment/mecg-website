import { type ApiObject, type ApolloSettings, object, str, list, num, threadLink } from "./apollo.ts";
import type { Row } from "./contract.ts";
import { check } from "./contract.ts";
import { asJson, audit, digest, job, persistSuppression, type Context } from "./database.ts";
import { allowedTime, localClock, returnDay } from "./schedule.ts";
import { humanStages } from "./policy.ts";
import { revoke } from "./leads.ts";

export type EventKind =
  | "sent"
  | "reply"
  | "company_reply"
  | "out_of_office"
  | "bounce"
  | "opt_out"
  | "task"
  | "scheduled"
  | "paused"
  | "resumed"
  | "enrolled"
  | "completed"
  | "removed"
  | "failed"
  | "hold";
export type ProviderEvent = {
  id: string;
  company: string;
  contact: string;
  kind: EventKind;
  at: string | null;
  data: ApiObject;
};
export function moment(raw: unknown) {
  if (typeof raw !== "string" || !raw) return null;
  const value = Date.parse(raw);
  return Number.isFinite(value) ? new Date(value).toISOString() : null;
}
export function replyKind(classification: unknown, body: unknown, other = false): EventKind {
  const c = str(classification).trim().toLowerCase().replace(/[ -]+/g, "_");
  const text = str(body)
    .toLowerCase()
    .split(/\r?\n[ \t]*(?:>|on [^\n]+wrote:|from:|-----original message-----)/, 1)[0]
    .replace(/\s+/g, " ")
    .trim();
  const withdrawal = [
    /\b(?:unsubscribe|opt[ -]?out|remove (?:me|us)|take (?:me|us) off|(?:be|being) removed from (?:the |this |your )?(?:email |mailing |distribution |contact )?list)\b/,
    /\b(?:do not|don[’']t|never) (?:e-?mail|contact|reach out|follow[ -]?up|send (?:me|us|any))\b/,
    /\b(?:stop (?:e-?mailing|contacting|sending|following up|reaching out)|no more (?:e-?mails?|messages?|follow[ -]?ups?))\b/,
    /^(?:please )?stop(?:[.!]|$)/,
  ];
  if (
    ["unsubscribe", "unsubscribed", "opt_out", "opted_out", "do_not_contact", "stop"].includes(c) ||
    withdrawal.some((pattern) => pattern.test(text))
  )
    return "opt_out";
  if (c === "out_of_office" || c === "ooo") return "out_of_office";
  return other ? "company_reply" : "reply";
}
export function campaignStatus(contact: ApiObject, s: Pick<ApolloSettings, "sequence">) {
  return list(contact.contact_campaign_statuses).find((c) => c.emailer_campaign_id === s.sequence);
}
export function risk(contact: ApiObject) {
  return (
    contact.email_unsubscribed === true ||
    contact.email_status !== "verified" ||
    contact.email_domain_catchall === true ||
    contact.free_domain === true ||
    !!contact.contact_job_change_event
  );
}
export function eventFor(
  c: Row,
  kind: EventKind,
  source: string,
  at: string | null,
  data: ApiObject = {},
  contact?: string,
): ProviderEvent {
  const key = kind === "company_reply" ? "reply" : kind;
  return {
    company: c.id,
    contact: contact ?? c.apolloId ?? "",
    kind,
    id: digest([c.id, key, source]),
    at,
    data,
  };
}
// Compare each provider step to the date signed for that step. Checking that a
// date occurs somewhere in the sequence cannot catch two steps on one day.
export function dispatchMismatch(
  messages: ApiObject[],
  s: Pick<ApolloSettings, "sequence" | "mailbox">,
  signed: { to: string; from: string; zone: string; messages: { day: string; subject: string }[] },
  followUpDay?: string | null,
) {
  const sent = new Map<number, string>();
  const active = new Map<number, string>();
  const threads = new Set<string>();
  for (const m of messages) {
    if (
      m.emailer_campaign_id !== s.sequence ||
      m.failed_at ||
      m.bounce ||
      ["failed", "not_sent", "drafted"].includes(str(m.status))
    )
      continue;
    const at = moment(m.completed_at);
    const pending = !at && ["scheduled", "queued", "pending"].includes(str(m.status));
    if (!at && !pending) continue;
    const step = Number(m.campaign_position);
    const on = at ?? moment(m.due_at);
    if (!Number.isInteger(step) || !signed.messages[step - 1] || !on)
      return "Apollo did not identify the approved step and date.";
    const expected = signed.messages[step - 1];
    const expectedDay = step === 2 && followUpDay ? followUpDay : expected.day;
    // The approved day ends the holiday break for this step, never before the return day.
    const resumeDay = expectedDay > returnDay ? expectedDay : returnDay;
    if (
      localClock(new Date(on), signed.zone).day !== expectedDay ||
      !allowedTime(new Date(on), signed.zone, resumeDay)
    )
      return "Apollo scheduled or sent a step outside its approved date or hours.";
    if (
      (m.to_email && str(m.to_email).trim().toLowerCase() !== signed.to.toLowerCase()) ||
      (m.from_email && str(m.from_email).trim().toLowerCase() !== signed.from.toLowerCase()) ||
      (m.email_account_id && m.email_account_id !== s.mailbox)
    )
      return "The sender or recipient differs from the approval.";
    if (step === 1 && m.subject && str(m.subject) !== expected.subject)
      return "The first subject differs from the approval.";
    if (at && Array.isArray(m.attachment_ids) && m.attachment_ids.length !== (step === 1 ? 1 : 0))
      return "The sent attachment count differs from the preview.";
    if (active.has(step) && active.get(step) !== m.id)
      return "Multiple Apollo messages share one approved step.";
    active.set(step, str(m.id));
    if (at) {
      sent.set(step, at);
      if (m.provider_thread_id) threads.add(str(m.provider_thread_id));
    }
  }
  if (threads.size > 1) return "Apollo split follow-ups across multiple threads.";
  for (const step of sent.keys())
    if (step > 1 && !sent.has(step - 1)) return "An earlier send is missing from the sequence.";
  return null;
}
export function decodeEvents(
  rows: Row[],
  s: ApolloSettings,
  messages: ApiObject[],
  tasks: ApiObject[],
  contacts: ApiObject[],
  feeds: Map<string, ApiObject[]>,
) {
  const events = new Map<string, ProviderEvent>();
  function emit(e: ProviderEvent) {
    const previous = events.get(e.id);
    events.set(
      e.id,
      previous ? { ...previous, at: previous.at ?? e.at, data: { ...previous.data, ...e.data } } : e,
    );
  }
  const known = rows.filter((c) => !!c.apolloId),
    byContact = new Map(known.map((c) => [c.apolloId, c])),
    byAccount = new Map(rows.filter((c) => c.accountId).map((c) => [c.accountId, c]));
  const messageIds = new Map<string, EventKind>();
  for (const contact of contacts) {
    const id = str(contact.id),
      c = byContact.get(id) ?? byAccount.get(str(contact.account_id));
    if (!c) continue;
    const state = campaignStatus(contact, s);
    if (contact.email_unsubscribed === true) emit(eventFor(c, "opt_out", id, null, {}, id));
    if (id !== c.apolloId) continue;
    if (state && /repl(y|ied)|responded/i.test(str(state.inactive_reason))) {
      const msg = str(state.in_response_to_emailer_message_id);
      if (!messages.some((m) => m.id === msg && m.replied === true))
        emit(
          eventFor(c, "company_reply", msg || id, moment(state.finished_at), {
            reason: "Apollo stopped the account after a reply.",
          }),
        );
    }
    if (risk(contact) && !contact.email_unsubscribed && state?.status === "active")
      emit(
        eventFor(c, "hold", id + "-verification", null, {
          reason: "Contact verification or employment changed.",
        }),
      );
  }
  for (const m of messages) {
    if (m.emailer_campaign_id !== s.sequence) continue;
    const provider = str(m.contact_id),
      c = byContact.get(provider) ?? byAccount.get(str(m.account_id));
    if (!c) continue;
    const id = str(m.id);
    check(id, "A message is missing its provider ID.");
    const other = provider !== c.apolloId;
    const thread = threadLink(s, m.provider_thread_id);
    const step = num(m.campaign_position);
    const data = { step, thread };
    const at = moment(m.completed_at),
      due = moment(m.due_at);
    if (!other) {
      if (at && !m.failed_at && !["failed", "not_sent", "scheduled", "drafted"].includes(str(m.status))) {
        emit(
          eventFor(c, "sent", id, at, {
            ...data,
            localDay: c.contact ? localClock(new Date(at), c.contact.zone).day : undefined,
            attachments: Array.isArray(m.attachment_ids) ? m.attachment_ids.length : null,
          }),
        );
        if (c.contact && !allowedTime(new Date(at), c.contact.zone, returnDay))
          emit(
            eventFor(c, "hold", id + "-window", at, {
              reason: "A provider send falls outside the approved local window.",
            }),
          );
      }
      if (due && !at && ["scheduled", "queued", "pending"].includes(str(m.status))) {
        emit(eventFor(c, "scheduled", id, due, { ...data, due }));
        if (c.contact && !allowedTime(new Date(due), c.contact.zone, returnDay))
          emit(
            eventFor(c, "hold", id + "-schedule", null, {
              reason: "A pending email falls outside the approved local window.",
            }),
          );
      }
      if (m.bounce === true || m.bounce === "hard" || /hard.?bounce/i.test(str(m.failure_reason)))
        emit(eventFor(c, "bounce", id, moment(m.failed_at), data));
      else if (m.failed_at || m.spam_blocked === true)
        emit(
          eventFor(c, "failed", id, moment(m.failed_at), {
            ...data,
            reason: "Apollo marked the message as failed.",
          }),
        );
      if (
        m.enable_tracking === true ||
        m.enable_click_tracking === true ||
        m.enable_open_tracking === true ||
        list(m.bcc_emails).length ||
        list(m.cc_emails).length ||
        list(m.recipients).length > 1
      )
        emit(
          eventFor(c, "hold", id + "-settings", null, { reason: "Tracking or extra recipients detected." }),
        );
    }
    // Apollo's outreach message body is our sent text. Only inspect a
    // supplied inbound field. Honor an explicit opt-out even without a flag.
    const kind = replyKind(m.reply_class, m.reply_body, other);
    if (m.replied === true || kind === "opt_out" || kind === "out_of_office") {
      messageIds.set(id, kind);
      emit(eventFor(c, kind, id, moment(m.replied_at), data, provider));
    }
  }
  for (const [provider, entries] of feeds) {
    const c = byContact.get(provider);
    if (!c) continue;
    for (const item of entries) {
      if (item.sequence_id !== s.sequence) continue;
      const type = str(item.type),
        message = str(item.emailer_message_id),
        when = moment(item.occurred_at);
      if (!["enrolled", "paused", "resumed", "failed", "completed", "removed", "replied"].includes(type))
        continue;
      const kind =
        type === "replied"
          ? (messageIds.get(message) ?? replyKind(item.reason, undefined))
          : (type as EventKind);
      emit(
        eventFor(c, kind, message || digest([provider, type, when]), when, { step: num(item.step_position) }),
      );
    }
  }
  for (const task of tasks) {
    if (task.emailer_campaign_id && task.emailer_campaign_id !== s.sequence) continue;
    const c = byContact.get(str(task.contact_id)) ?? byAccount.get(str(task.account_id));
    if (!c || !task.id) continue;
    const due = moment(task.due_at ?? task.due_date);
    const status = task.completed_at
      ? "completed"
      : task.skipped_at
        ? "cancelled"
        : str(task.status) || "open";
    emit(
      eventFor(c, "task", str(task.id), moment(task.created_at), {
        due,
        status,
        headline: (str(task.title) || str(task.subject) || str(task.type) || "Apollo task").slice(0, 240),
      }),
    );
  }
  // Record opt-outs first. An opted-out account ignores all other transitions,
  // including a reply from the same provider page that would queue an alert.
  const priority = (k: EventKind) =>
    (
      ({
        out_of_office: 1,
        failed: 2,
        hold: 3,
        bounce: 4,
        company_reply: 5,
        reply: 5,
        opt_out: -1,
      }) as Partial<Record<EventKind, number>>
    )[k] ?? 0;
  return [...events.values()].sort(
    (a, b) => priority(a.kind) - priority(b.kind) || (a.at ?? "").localeCompare(b.at ?? ""),
  );
}
export async function applyEvent(ctx: Context, row: Row, event: ProviderEvent) {
  const { db, now } = ctx;
  check(event.company === row.id, "Activity company mismatch.");
  const { id, kind, at, data } = event;
  const inserted = await db`insert into activities(id,mecg_id,contact_id,kind,occurred_at,seen_at,data)
    values(${id},${row.id},${row.contactId},${kind},${at},${now},${asJson(db, data)}) on conflict(id) do nothing returning id`;
  if (!inserted.length) {
    if (kind === "task" || kind === "scheduled")
      await db`update activities set data=${asJson(db, data)},occurred_at=${at} where id=${id} and (data is distinct from ${asJson(db, data)} or occurred_at is distinct from ${at}::timestamptz)`;
    else if (at)
      await db`update activities set occurred_at=coalesce(occurred_at,${at}) where id=${id} and occurred_at is null`;
    return false;
  }
  const when = at ?? now.toISOString();
  const [record] = await db`select stage,responded_at from companies where mecg_id=${row.id}`;
  const stage = record.stage;
  const protectedStage = humanStages.some((s) => s === stage);
  const replied = !!record.responded_at;
  const ignored = stage === "Opted out";
  let next = stage,
    reason = "",
    stop = false;
  const provider: ApiObject = {};
  if (typeof data.thread === "string") provider.thread = data.thread;
  if (kind === "sent") {
    provider.sentAt = when;
    if (data.step === 1 && row.approval) {
      await db`update packets_sent p set sent_at=${when} from approvals a where a.id=${row.approval.id} and p.id=(a.snapshot->'pdf'->>'id')::uuid and p.mecg_id=${row.id} and p.sent_at is null`;
      await db`update dispatches set state='sent',sent_at=${when},problem=null,updated_at=${now} where approval_id=${row.approval.id} and state<>'sent'`;
      await db`insert into follow_ups(approval_id,mecg_id,state,send_day,return_offset,source,thread_id,updated_at)
        select a.id,${row.id},'ready',(a.snapshot#>>'{messages,1,day}')::date,s.return_offset,'wave',${typeof data.thread === "string" ? data.thread : null},${now}
        from approvals a, settings s where a.id=${row.approval.id} and s.id=true
        on conflict(approval_id) do update set
          state=case when follow_ups.state='scheduled' then 'ready' else follow_ups.state end,
          thread_id=coalesce(follow_ups.thread_id,excluded.thread_id),
          updated_at=${now}`;
    } else if (data.step === 2 && row.approval) {
      await db`update follow_ups set state='sent',sent_at=${when},problem=null,updated_at=${now} where approval_id=${row.approval.id} and state<>'sent'`;
    }
  }
  if (kind === "opt_out") {
    if (!ignored) {
      next = "Opted out";
      reason = "Permanent suppression";
      stop = true;
      await persistSuppression(ctx, row, "Opt-out");
      await revoke(ctx, row, "Permanent opt-out");
      provider.emailStatus = "opted out";
    }
  } else if (!ignored && (kind === "reply" || kind === "company_reply")) {
    next = protectedStage ? stage : "Replied";
    stop = true;
    provider.repliedAt = when;
    await db`update companies set responded_at=${when},handled_at=null where mecg_id=${row.id}`;
    await db`insert into alerts(mecg_id,audience,event_key,kind,created_at) values(${row.id},'approver',${id},'Reply',${now}) on conflict do nothing`;
  } else if (!ignored && !replied && !protectedStage) {
    if (kind === "bounce") {
      next = "Bounced";
      reason = "Hard bounce. Review another contact.";
      stop = true;
      provider.bouncedAt = when;
      provider.emailStatus = "bounced";
      await db`update contacts set closed_at=${now},person=jsonb_set(person,'{status}','"bounced"') where id=${row.contactId}`;
      // A replacement can be selected only after the provider confirms a
      // terminal state. A reversible pause is insufficient after a bounce.
      await db`update enrollments set status='uncertain',next_at=null where contact_id=${row.contactId}`;
      await revoke(ctx, row, "Hard bounce");
    } else if ((kind === "out_of_office" || kind === "hold" || kind === "failed") && stage !== "Bounced") {
      next = "Paused";
      reason =
        kind === "out_of_office"
          ? "Out of office. Ayaan decides when to resume."
          : str(data.reason) || "Check this contact in Apollo.";
      stop = true;
      await db`update enrollments set status='paused',next_at=null,out_of_office=out_of_office or ${kind === "out_of_office"} where contact_id=${row.contactId}`;
    } else if (kind === "paused" && stage === "Enrolled") next = "Paused";
    else if (kind === "completed" && stage === "Enrolled") next = "Closed";
  }
  // An automatic reply remains on the timeline. It must not keep a later
  // human reply out of the queue, or leave a closed contact in Today.
  if (stop && ["reply", "company_reply", "opt_out", "bounce"].includes(kind)) {
    await db`update enrollments set out_of_office=false where contact_id=${row.contactId} and out_of_office`;
    if (row.approval) {
      const skipReason = kind === "opt_out" ? "Opted out" : kind === "bounce" ? "Bounced" : "Replied";
      await db`update follow_ups set state='skipped',requested_by=null,requested_at=null,problem=${skipReason},updated_at=${now}
        where approval_id=${row.approval.id} and state not in ('sent','skipped')`;
    }
  }
  if (kind === "out_of_office" && row.approval) {
    await db`update follow_ups set state=case when state='requested' then 'ready' else state end,
      requested_by=null,requested_at=null,
      problem='Out of office reply received. Set their return-to-work date.',updated_at=${now}
      where approval_id=${row.approval.id} and state not in ('sending','sent','skipped')`;
  }
  if (stop && row.apolloId) {
    const key = kind === "opt_out" ? "suppress" : "stop";
    await job(db, key, row.id, key + ":" + id, {
      contact: row.apolloId,
      finish: kind === "reply" || kind === "company_reply",
      reason: kind,
    });
    await db`update enrollments set next_at=null where contact_id=${row.contactId}`;
  }
  if (row.contactId && Object.keys(provider).length)
    await db`update contacts set apollo_status=apollo_status||${asJson(db, provider)} where id=${row.contactId}`;
  if (next !== stage || stop) {
    await db`update companies set stage=${next},reason=${reason},version=version+1,updated_at=${now} where mecg_id=${row.id}`;
    await audit(ctx, row.id, "Apollo · " + kind, { stage }, { stage: next, providerEvent: id });
  }
  return true;
}
export function statusCode(value: unknown) {
  switch (str(value).toLowerCase()) {
    case "active":
    case "in_progress":
    case "scheduled":
      return "active";
    case "paused":
      return "paused";
    case "finished":
    case "completed":
      return "finished";
    case "stopped":
    case "removed":
      return "stopped";
    case "failed":
    case "bounced":
      return "failed";
    default:
      return "uncertain";
  }
}
export function remoteSummary(contact: ApiObject, s: ApolloSettings, now: Date) {
  const fields = object(contact.typed_custom_fields);
  return {
    stage: str(contact.contact_stage_id),
    owner: str(contact.owner_id),
    emailStatus: str(contact.email_status),
    lastSync: now.toISOString(),
    labels: Array.isArray(contact.label_ids) ? contact.label_ids.filter((v) => typeof v === "string") : [],
    custom: Object.fromEntries(Object.entries(s.fields).map(([k, id]) => [k, str(fields[id])])),
  };
}
