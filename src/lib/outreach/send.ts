// Moves one approved first email from an Apollo draft to a confirmed delivery.
// Runs in its own lane so a long pull cannot delay a send, and so a send can
// never hold the emergency lane.
import { ApolloFailure, list, object, str, type ApiObject, type Apollo } from "./apollo.ts";
import { check, deliveryConfirmed, Refused, type Row } from "./contract.ts";
import { audit, book, getPreview, rowAt, type Context, type Runtime } from "./database.ts";
import { applyEvent, campaignStatus, eventFor, moment, risk, statusCode } from "./events.ts";
import type { Preview } from "./mail.ts";
import { agent } from "./pull.ts";
import { demandConnection } from "./push.ts";
import { sendWindow } from "./schedule.ts";
import { htmlText } from "./sequence.ts";

export const undoSeconds = 20;
const batch = 10;
type Item = {
  approval: string;
  company: string;
  state: string;
  message: string | null;
  task: string | null;
  contact: string;
  attempted: Date | null;
  snapshot: Preview;
};

export function plainText(html: string) {
  return html
    .replace(/<(?:style|script|head)\b[\s\S]*?<\/(?:style|script|head)>/gi, "")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}
// Compare what Apollo stored with what was signed. A field Apollo leaves out
// counts as a mismatch, because it could hide a different recipient or copy.
export function draftMismatch(m: ApiObject, signed: Preview, mailbox: string, contact: string) {
  const mail = signed.messages[0];
  const people = list(m.recipients);
  if (
    m.contact_id !== contact ||
    str(m.to_email).toLowerCase() !== signed.to.toLowerCase() ||
    people.length !== 1 ||
    str(people[0].email).toLowerCase() !== signed.to.toLowerCase() ||
    people[0].recipient_type_cd !== "to" ||
    (Array.isArray(m.cc_emails) && m.cc_emails.length) ||
    (Array.isArray(m.bcc_emails) && m.bcc_emails.length)
  )
    return "The draft in Apollo has a different recipient.";
  if (m.email_account_id !== mailbox || str(m.from_email).toLowerCase() !== signed.from.toLowerCase())
    return "The draft in Apollo uses a different mailbox.";
  if (
    str(m.subject).trim() !== mail.subject ||
    plainText(str(m.body_html)) !== plainText(htmlText(mail.body))
  )
    return "The draft in Apollo differs from the approved email.";
  if (m.enable_tracking !== false) return "Tracking is on for this draft in Apollo.";
  return null;
}
const attached = (m: ApiObject) => (Array.isArray(m.attachment_ids) ? m.attachment_ids.length : 0);

async function open(env: Runtime) {
  return agent(env, async ({ db }) =>
    (
      await db`select d.*,a.snapshot,t.apollo_contact_id from dispatches d
        join approvals a on a.id=d.approval_id and a.revoked_at is null
        join contacts t on t.mecg_id=d.mecg_id and t.closed_at is null and t.apollo_contact_id is not null
        where d.state in ('drafting','attach','ready','requested','sending')
        order by d.requested_at nulls last,d.updated_at`
    ).map((d): Item & { checked: Date | null; requested: Date | null } => ({
      approval: d.approval_id,
      company: d.mecg_id,
      state: d.state,
      message: d.message_id,
      task: d.task_id,
      contact: d.apollo_contact_id,
      attempted: d.attempted_at,
      checked: d.checked_at,
      requested: d.requested_at,
      snapshot: d.snapshot,
    })),
  );
}
async function settle(
  env: Runtime,
  item: Item,
  from: string[],
  state: string,
  problem: string | null = null,
) {
  return agent(
    env,
    async (ctx) => {
      const { db, now } = ctx;
      const changed =
        await db`update dispatches set state=${state},problem=${problem},checked_at=${now},updated_at=${now}
        where approval_id=${item.approval} and state=any(${from}::text[]) returning approval_id`;
      if (changed.length && problem) await audit(ctx, item.company, "Email · " + state, null, { problem });
      return changed.length > 0;
    },
    true,
  );
}
function sendable(ctx: Context, b: Awaited<ReturnType<typeof book>>, item: Item, api: Apollo): Row {
  const row = rowAt(b, item.company);
  check(!ctx.env.test && !b.guard.blockers.length, b.guard.blockers[0] ?? "Delivery is off.");
  check(
    row.stage === "Enrolled" && row.enrollment?.status === "active" && !row.suppressed && !row.respondedAt,
    "The company replied, opted out or was paused.",
  );
  check(
    row.approval?.id === item.approval &&
      deliveryConfirmed(row.approval, api.settings.senderApproverId) &&
      getPreview(ctx, b, row).hash === row.approval.digest,
    "The record changed after approval.",
  );
  return row;
}
async function prepare(env: Runtime, api: Apollo, items: Item[]) {
  const tasks = (await api.tasks()).filter(
    (t) => t.emailer_campaign_id === api.settings.sequence && !t.completed_at && !t.skipped_at,
  );
  for (const item of items) {
    const own = tasks.filter((t) => t.contact_id === item.contact);
    // Apollo creates the manual step shortly after enrollment. Try again later.
    if (!own.length) continue;
    if (own.length > 1) {
      await settle(env, item, ["drafting"], "blocked", "Apollo has two open first steps for this contact.");
      continue;
    }
    const mail = item.snapshot.messages[0];
    const message = await api.draft({
      contact: item.contact,
      task: str(own[0].id),
      to: item.snapshot.to,
      subject: mail.subject,
      html: htmlText(mail.body),
    });
    const problem = draftMismatch(message, item.snapshot, api.settings.mailbox, item.contact);
    await agent(
      env,
      async ({ db, now }) => {
        await db`update dispatches set message_id=${str(message.id)},task_id=${str(own[0].id)},checked_at=${now},updated_at=${now},
        state=${problem ? "blocked" : attached(message) === 1 ? "ready" : "attach"},problem=${problem}
        where approval_id=${item.approval} and state='drafting'`;
      },
      true,
    );
  }
}
async function resolve(env: Runtime, api: Apollo, item: Item) {
  const result = await api.sendStatus(item.message!);
  const status = str(result.status);
  if (status === "completed") {
    await agent(
      env,
      async (ctx) => {
        const row = rowAt(await book(ctx), item.company);
        const at = moment(result.completed_at) ?? ctx.now.toISOString();
        // The same event ID as the regular pull, so the send is counted once.
        await applyEvent(ctx, row, eventFor(row, "sent", item.message!, at, { step: 1, attachments: 1 }));
        await ctx.db`update dispatches set state='sent',sent_at=${at},problem=null,updated_at=${ctx.now} where approval_id=${item.approval}`;
        await audit(ctx, item.company, "Email 1 sent", null, {
          approval: item.approval,
          at,
        });
      },
      true,
    );
    return true;
  }
  if (status === "failed") {
    const why = str(result.failure_reason) || str(result.not_sent_reason).replaceAll("_", " ");
    await settle(env, item, ["sending"], "failed", "Apollo could not send this email. " + why.slice(0, 160));
  } else if (status === "drafted" && item.attempted && +env.now() - +item.attempted > 120000) {
    // Two minutes later Apollo still holds an unsent draft: the request never
    // arrived. A person decides whether to press Send again.
    await settle(env, item, ["sending"], "ready", "Apollo did not receive this send. Nothing went out.");
  }
  return false;
}
async function dispatch(env: Runtime, api: Apollo, item: Item, message: ApiObject | undefined) {
  const row = await agent(env, async (ctx) => sendable(ctx, await book(ctx), item, api));
  const window = sendWindow(env.now(), row.contact!.zone, item.snapshot.messages[0].day);
  if (window === "wait") return false;
  check(window === "open", "The 8 to 11 am local window passed before this email could go out.");
  check(message, "The draft is missing from Apollo.");
  const problem = draftMismatch(message, item.snapshot, api.settings.mailbox, item.contact);
  check(!problem, problem ?? "");
  check(attached(message) === 1, "Attach exactly one PDF to this draft in Apollo.");
  const remote = await api.contact(item.contact);
  const state = campaignStatus(remote, api.settings);
  check(!risk(remote) && statusCode(state?.status) === "active", "Apollo no longer clears this contact.");
  const claimed = await agent(
    env,
    async (ctx) => {
      sendable(ctx, await book(ctx), item, api);
      return ctx.db`update dispatches set state='sending',attempted_at=${ctx.now},updated_at=${ctx.now}
        where approval_id=${item.approval} and state='requested' returning approval_id`;
    },
    true,
  );
  if (!claimed.length) return false;
  item.attempted = env.now();
  try {
    await api.sendNow(item.message!);
  } catch (error) {
    // Refusals (4xx) mean nothing was queued, unless Apollo says it already
    // was. Lost responses stay in 'sending' until the status answers.
    if (error instanceof ApolloFailure && !error.ambiguous && error.status !== 422) {
      await settle(env, item, ["sending"], "failed", error.message);
      return false;
    }
  }
  return resolve(env, api, item);
}
export async function deliver(env: Runtime, api: Apollo) {
  const connection = await env.sql.reserve();
  let locked = false;
  try {
    [{ acquired: locked }] = await connection`select pg_try_advisory_lock(137426179,29) acquired`;
    if (!locked) return { status: "busy" as const };
    const items = await open(env);
    const now = +env.now();
    const drafting = items.filter((i) => i.state === "drafting");
    const waiting = items.filter((i) => i.state === "attach" && (!i.checked || now - +i.checked >= 60000));
    const queued = items.filter((i) => i.state === "requested" && now - +i.requested! >= undoSeconds * 1000);
    const flying = items.filter((i) => i.state === "sending");
    if (!drafting.length && !waiting.length && !queued.length && !flying.length)
      return { status: "idle" as const };
    demandConnection(env, api);
    let sent = 0;
    // Always learn the outcome of earlier sends first, even while paused.
    for (const item of flying) if (await resolve(env, api, item)) sent++;
    const { blockers } = await agent(env, async (ctx) => (await book(ctx)).guard);
    if (blockers.length || env.test) return { status: "ok" as const, sent };
    await api.identity();
    check((await api.sequence()).active === true, "The approved sequence is not active.");
    if (drafting.length) await prepare(env, api, drafting.slice(0, batch));
    const due = queued.filter(
      (i) => sendWindow(env.now(), i.snapshot.zone, i.snapshot.messages[0].day) !== "wait",
    );
    if (waiting.length || due.length) {
      const drafts = new Map((await api.drafts()).map((m) => [str(m.id), object(m)]));
      for (const item of waiting) {
        const m = drafts.get(item.message!);
        const problem = m
          ? draftMismatch(m, item.snapshot, api.settings.mailbox, item.contact)
          : "The draft is missing from Apollo.";
        const files = m ? attached(m) : 0;
        await settle(
          env,
          item,
          ["attach"],
          problem ? "blocked" : files === 1 ? "ready" : "attach",
          problem ??
            (files > 1 ? "Apollo shows " + files + " files on this draft. Keep only the packet." : null),
        );
      }
      for (const item of due.slice(0, batch)) {
        try {
          if (await dispatch(env, api, item, drafts.get(item.message!))) sent++;
        } catch (error) {
          // Only failures before the send request reach this point.
          if (!(error instanceof Refused)) throw error;
          await settle(env, item, ["requested"], "ready", error.message);
        }
      }
    }
    return { status: "ok" as const, sent };
  } finally {
    if (locked) await connection`select pg_advisory_unlock(137426179,29)`;
    connection.release();
  }
}
