import { object, str, type ApiObject, type Apollo } from "./apollo.ts";
import { check, deliveryConfirmed, preparationConfirmed, type Row } from "./contract.ts";
import {
  asJson,
  audit,
  book,
  digest,
  getRows,
  getSettings,
  job,
  requestEmergency,
  scoped,
  writer,
  type Context,
  type Runtime,
} from "./database.ts";
import {
  applyEvent,
  campaignStatus,
  decodeEvents,
  dispatchMismatch,
  eventFor,
  moment,
  remoteSummary,
  statusCode,
} from "./events.ts";
import { isoDay } from "./policy.ts";
import { inBreak, localClock, plannedDates, restartDay, returnDay, waveDay } from "./schedule.ts";

export async function agent<T>(
  env: Runtime,
  operation: (ctx: Context) => Promise<T>,
  write = false,
): Promise<T> {
  const result = await env.sql.begin(async (db) => {
    await scoped(db);
    if (write) await writer(db);
    const now = env.now();
    return operation({
      db,
      env,
      now,
      today: isoDay(now),
      actor: { id: "", name: "Apollo sync", role: "admin", approver: false, principal: false },
    });
  });
  return result as T;
}
export async function pull(env: Runtime, api: Apollo) {
  const s = api.settings;
  const current = await agent(env, (ctx) => getRows(ctx));
  const known = current.filter((c) => !!c.apolloId);
  const related = new Set(known.map((c) => c.apolloId));
  const accounts = new Set(current.map((c) => c.accountId).filter(Boolean));
  const contacts = (await api.contacts()).filter(
    (c) => related.has(str(c.id)) || (!!c.account_id && accounts.has(str(c.account_id))),
  );
  const contactIds = new Set(contacts.map((c) => str(c.id)));
  const messages = await api.messages();
  const feeds = new Map<string, ApiObject[]>();
  // Read the event feed only where status or reply metadata changed. Looking
  // up one activity feed per company every five minutes would exhaust quotas.
  const changes = new Set<string>();
  for (const msg of messages) {
    const id = str(msg.contact_id);
    if (
      msg.replied === true &&
      known.some((c) => c.apolloId === id && !c.respondedAt && !c.enrollment?.outOfOffice)
    )
      changes.add(id);
  }
  for (const remote of contacts) {
    const state = campaignStatus(remote, s);
    const row = known.find((c) => c.apolloId === remote.id);
    if (row && state && statusCode(state.status) !== row.enrollment?.status) changes.add(str(remote.id));
  }
  const events = decodeEvents(current, s, messages, [], contacts, feeds);
  let pulled = 0,
    unexpected = 0;
  await agent(
    env,
    async (ctx) => {
      const { db } = ctx;
      const cfg = await getSettings(db);
      const resumeDay = cfg.followUpDay || restartDay;
      const fresh = await getRows(ctx);
      const byId = new Map(fresh.map((r) => [r.id, r]));
      for (const remote of contacts) {
        const row = fresh.find((r) => r.apolloId === remote.id);
        if (!row?.contactId) continue;
        const summary = remoteSummary(remote, s, ctx.now);
        const state = campaignStatus(remote, s);
        if (
          digest({ ...summary, lastSync: null }) !==
          digest({
            ...row.provider,
            lastSync: null,
            thread: undefined,
            sentAt: undefined,
            repliedAt: undefined,
            bouncedAt: undefined,
          })
        ) {
          await db`update contacts set apollo_status=apollo_status||${asJson(db, summary)} where id=${row.contactId}`;
          pulled++;
        }
        const mismatch =
          str(remote.email).toLowerCase() !== row.contact?.address ||
          str(remote.first_name) !== row.contact?.first ||
          str(remote.last_name) !== row.contact?.last ||
          (remote.title && remote.title !== row.contact?.title) ||
          (!!remote.account_id && !!row.accountId && remote.account_id !== row.accountId);
        if (mismatch)
          events.push(
            eventFor(row, "hold", "contact-drift", null, {
              reason: "Apollo contact identity differs from the approval.",
            }),
          );
        if (!state || !row.enrollment) continue;
        const status = statusCode(state.status);
        const pending =
          messages
            .filter(
              (m) =>
                m.contact_id === row.apolloId &&
                !m.completed_at &&
                !m.failed_at &&
                ["scheduled", "queued", "pending"].includes(str(m.status)) &&
                moment(m.due_at),
            )
            .map((m) => moment(m.due_at)!)
            .sort()[0] ?? null;
        const next = status === "active" ? pending : null;
        const position = Number(state.current_step_position);
        await db`update enrollments set status=${status},step=${Number.isInteger(position) ? position : row.enrollment.step},next_at=${next},
        provider_id=${str(state.id) || null},snapshot=${asJson(db, { autoUnpause: moment(state.auto_unpause_at), pausedAt: moment(state.paused_at), reason: str(state.inactive_reason) })} where id=${row.enrollment.id}`;
        if (
          status === "uncertain" ||
          (status === "active" && (row.enrollment.outOfOffice || row.suppressed || row.respondedAt))
        )
          events.push(
            eventFor(row, "hold", "unsafe-status:" + str(state.id), null, {
              reason: "Unconfirmed sequence state. Inspect Apollo.",
            }),
          );
        if (state.auto_unpause_at && row.enrollment.outOfOffice)
          await job(db, "stop", row.id, "ooo-lock:" + row.enrollment.id, {
            contact: row.apolloId,
            reason: "out_of_office",
          });
        if (
          status === "finished" &&
          row.stage === "Enrolled" &&
          !messages.some((m) => m.contact_id === row.apolloId && m.replied === true)
        )
          events.push(eventFor(row, "completed", str(state.id), moment(state.finished_at)));
        if (status === "paused" && row.stage === "Enrolled")
          events.push(eventFor(row, "paused", str(state.id), moment(state.paused_at)));
        if (
          status === "active" &&
          row.stage === "Paused" &&
          !row.enrollment.outOfOffice &&
          !row.respondedAt &&
          row.contact &&
          localClock(ctx.now, row.contact.zone).day >= resumeDay &&
          row.reason === "Holiday pause"
        ) {
          await db`update companies set stage='Enrolled',reason='',updated_at=${ctx.now},version=version+1 where mecg_id=${row.id}`;
        }
        if (row.approval) {
          const [signed] = await db`select snapshot from approvals where id=${row.approval.id}`;
          const variables = object(signed?.snapshot?.variables);
          if (
            ["active", "paused"].includes(status) &&
            (!preparationConfirmed(row.approval, s.senderApproverId) ||
              // A delivered email always needs its recorded Send permission.
              (messages.some((m) => m.contact_id === row.apolloId && m.completed_at) &&
                !deliveryConfirmed(row.approval, s.senderApproverId)) ||
              Object.entries(variables).some(([k, v]) => v !== summary.custom[k]))
          )
            events.push(
              eventFor(row, "hold", "variables:" + digest(summary.custom), null, {
                reason: "Apollo merge fields changed after approval.",
              }),
            );
          const reason = signed?.snapshot
            ? dispatchMismatch(
                messages.filter((m) => m.contact_id === row.apolloId),
                s,
                signed.snapshot,
                row.followUp?.sendDay,
              )
            : "Missing approved snapshot.";
          if (reason)
            events.push(
              eventFor(row, "hold", "dispatch:" + digest([row.approval.id, reason]), null, { reason }),
            );
        }
      }
      const seen = new Set<string>();
      for (const e of events) {
        const row = byId.get(e.company);
        if (!row || seen.has(e.id)) continue;
        seen.add(e.id);
        if (await applyEvent(ctx, row, e)) pulled++;
      }
      for (const row of fresh.filter(
        (r) =>
          r.apolloId &&
          r.enrollment &&
          ["active", "paused"].includes(r.enrollment.status) &&
          !contactIds.has(r.apolloId),
      )) {
        const event = eventFor(row, "hold", "label-removed", null, {
          reason: "An enrolled contact disappeared from the campaign label.",
        });
        if (await applyEvent(ctx, row, event)) pulled++;
      }
      const unexpectedMessages = messages.filter(
        (m) =>
          m.emailer_campaign_id === s.sequence &&
          !related.has(str(m.contact_id)) &&
          !accounts.has(str(m.account_id)),
      );
      if (unexpectedMessages.length || events.some((e) => e.kind === "hold")) {
        unexpected = unexpectedMessages.length || 1;
        await requestEmergency(
          ctx,
          digest([
            unexpectedMessages.map((m) => m.id),
            events.filter((e) => e.kind === "hold").map((e) => e.id),
          ]),
        );
        await audit(ctx, null, "Provider mismatch", null, {
          unlinked: unexpectedMessages.length,
          holds: events.filter((e) => e.kind === "hold").length,
        });
      }
    },
    true,
  );
  // Release the write transaction before any notification or follow-up read.
  // A slow task list or a missing credits entitlement must not hide a reply.
  async function details(full: boolean) {
    let count = 0;
    if (full) {
      const taskEvents = decodeEvents(current, s, [], await api.tasks(), [], new Map());
      await agent(
        env,
        async (ctx) => {
          const db = ctx.db;
          const open = taskEvents.map((e) => e.id);
          const byId = new Map((await getRows(ctx)).map((r) => [r.id, r]));
          for (const e of taskEvents) {
            const row = byId.get(e.company);
            if (row && (await applyEvent(ctx, row, e))) count++;
          }
          await db`update activities set data=data||'{"status":"deleted"}'::jsonb where kind='task' and not (id=any(${open}::text[])) and data->>'status' not in ('deleted','completed','cancelled','done')`;
        },
        true,
      );
    }
    for (const id of [...changes].slice(0, 4)) {
      if (!related.has(id)) continue;
      feeds.set(id, await api.events(id));
      const events = decodeEvents(
        current,
        s,
        messages.filter((m) => m.contact_id === id),
        [],
        [],
        new Map([[id, feeds.get(id)!]]),
      );
      await agent(
        env,
        async (ctx) => {
          const row = (await getRows(ctx)).find((r) => r.apolloId === id);
          if (!row) return;
          for (const e of events) if (e.company === row.id && (await applyEvent(ctx, row, e))) count++;
        },
        true,
      );
    }
    return count;
  }
  return { pulled, unexpected, details };
}

// Unknown dates stay protected.
function startedAfterBreak(committed: { id: string; day: string }[], approval?: string) {
  const days = committed.filter((c) => c.id === approval).map((c) => c.day);
  return days.length > 0 && days.every((day) => day >= returnDay);
}

export async function protectHolidays(env: Runtime, api: Apollo) {
  const s = api.settings;
  const b = await agent(env, (ctx) => book(ctx));
  // A date-only cohort change must never turn off earlier holiday checks.
  const targetResume = b.config.followUpDay || restartDay;
  const scheduled = plannedDates(waveDay, targetResume);
  let count = 0;
  const rows = b.rows.filter(
    (c) =>
      c.contact &&
      c.apolloId &&
      c.enrollment &&
      !c.enrollment.outOfOffice &&
      !c.suppressed &&
      !c.respondedAt &&
      ["active", "paused"].includes(c.enrollment.status) &&
      // January waves start after the break and never carry a holiday pause. Read
      // the cohort from the approved dates, not from the configured wave.
      !startedAfterBreak(b.commitments, c.approval?.id),
  );
  for (const row of rows) {
    const clock = localClock(env.now(), row.contact!.zone);
    if (!inBreak(clock.day, targetResume) && !(clock.day === waveDay && clock.hour >= 11)) continue;
    if (row.reason === "Holiday pause" && row.enrollment?.status === "paused") continue;
    const provider = await api.contact(row.apolloId!);
    const state = campaignStatus(provider, s);
    const unpause = moment(state?.auto_unpause_at);
    const resume = unpause ? localClock(new Date(unpause), row.contact!.zone) : null;
    if (
      statusCode(state?.status) === "paused" &&
      resume?.day === scheduled[1] &&
      resume.hour === 8 &&
      resume.minute === 0
    ) {
      await agent(
        env,
        async ({ db, now }) => {
          await db`update companies set stage='Paused',reason='Holiday pause',version=version+1,updated_at=${now} where mecg_id=${row.id} and stage in ('Enrolled','Paused')`;
          await db`update enrollments set status='paused',next_at=null where id=${row.enrollment!.id}`;
        },
        true,
      );
      continue;
    }
    // The documented existing-contact status endpoint exposes stop, not a
    // scheduled resume. Fail closed if the tested native pause is absent.
    await agent(
      env,
      async (ctx) => {
        await ctx.db`update settings set frozen=true,updated_at=${ctx.now} where id`;
        await job(ctx.db, "holiday", row.id, "holiday:" + row.enrollment!.id, {
          contact: row.apolloId,
          reason: "holiday",
        });
        await audit(ctx, row.id, "Holiday schedule unconfirmed", null, { required: targetResume });
      },
      true,
    );
    count++;
  }
  return count;
}

export function trustedRecipient(row: Row, allowed: Set<string> | null) {
  check(
    row.contact && (!allowed || allowed.has(row.contact.address)),
    "This address is outside the controlled inbox list.",
  );
}
