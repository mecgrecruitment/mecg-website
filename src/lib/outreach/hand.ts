// Emails a VP sends by hand from the shared MECG Gmail. The website prepares the draft,
// records the approval and tracks the sends. It cannot send anything itself.
import type postgres from "postgres";
import { z } from "zod";
import { businessDay, localClock } from "./schedule.ts";

export type HandEmail = { step: number; subject: string; body: string };
export type HandState =
  "backup" | "hold" | "address" | "approve" | "send" | "spaced" | "followup" | "waiting" | "done";
// A second person at the company, for use only after the first one is done.
export type Backup = {
  ready: boolean;
  // The first day a switch is allowed when nobody replies, once email 3 is out.
  from: string | null;
  fullName: string;
  title: string;
  // Held back until a switch is allowed, so nobody emails both people.
  address: string;
};
export type Past = {
  fullName: string;
  address: string;
  sent: (string | null)[];
  result: "bounced" | "no reply";
  emails: HandEmail[];
};
// Someone else being emailed at the same company.
export type Colleague = { slot: number; fullName: string; personTitle: string; sentAt: string | null };
export type HandSend = {
  slot: number;
  others: Colleague[];
  // The first day this person may be emailed, when a colleague was emailed recently.
  waitUntil: string | null;
  state: HandState;
  senderId: string;
  senderName: string;
  mine: boolean;
  firstBatch: boolean;
  firstName: string;
  fullName: string;
  personTitle: string;
  address: string;
  note: string;
  hold: boolean;
  approvedAt: string | null;
  sent: (string | null)[];
  // The next follow-up to send and the day it is due.
  next: { step: number; day: string } | null;
  outcome: "replied" | "declined" | null;
  // The address in use came from a mail server that accepts anything.
  mayBounce: boolean;
  backup: Backup | null;
  // People emailed here before a bounce or a switch, oldest first.
  past: Past[];
  // Why nobody may email this company any more, "" while it is open.
  closed: string;
  version: number;
};
export class HandError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
const need: (ok: unknown, message: string, status?: number) => asserts ok = (ok, message, status = 400) => {
  if (!ok) throw new HandError(message, status);
};
// The loader logs unconfirmed addresses under this action. The page matches the
// logged address to the one in use, so the label goes when a person changes it.
export const unconfirmedAction = "Hand send: unconfirmed address";
// The loader logs each backup under this action, and the newest one counts.
export const backupAction = "Hand send: backup person";
export const switchAction = "Hand send: switch";
export const bouncedAction = "Hand send: bounced";
// Business days to wait after email 3. It matches the longest gap in the
// sequence, so the last email gets at least as long as the ones before it.
export const replyWindow = 7;
// Business days between first emails to two people at one company.
export const personGap = 3;
// The loader stores this address's fingerprint in the do-not-contact list. The
// website must produce the same one, which proves both use the same key.
export const keyCheckAddress = "key-check@mecg.invalid";
export const eastern = (at: Date) => localClock(at, "America/Detroit").day;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

// Email 2 is five business days after email 1, email 3 seven after email 2.
export function nextFollowUp(sent: (string | null)[]) {
  if (!sent[0] || sent[2]) return null;
  return sent[1]
    ? { step: 3, day: businessDay(eastern(new Date(sent[1])), 7) }
    : { step: 2, day: businessDay(eastern(new Date(sent[0])), 5) };
}
// Hand emails that certainly use up `day`: those already sent that day and
// follow-ups falling due on it. Overdue follow-ups and first emails that are
// only approved don't count, or a backlog would block the automatic list for
// weeks. They fit in the minimum kept free (scheduledTraffic).
export function handLoad(rows: readonly postgres.Row[], day: string) {
  let count = 0;
  for (const r of rows) {
    const sent = [iso(r.sent_1_at), iso(r.sent_2_at), iso(r.sent_3_at)];
    count += sent.filter((at) => at && eastern(new Date(at)) === day).length;
    if (r.outcome || r.hold || r.stage !== "Review") continue;
    if (nextFollowUp(sent)?.day === day) count++;
  }
  return count;
}
// A bounce or a switch to a backup clears a row's send dates and keeps them in
// the audit log. Those emails still used up the day's limit.
export async function clearedSends(db: postgres.TransactionSql, day: string): Promise<number> {
  const [r] = await db`
    select count(*)::int as n from audit_log a,
      lateral jsonb_array_elements_text(case when jsonb_typeof(a.before_value #> '{hand,sent}') = 'array'
        then a.before_value #> '{hand,sent}' else '[]'::jsonb end) v(at)
    where a.action in (${bouncedAction}, ${switchAction}) and v.at is not null
      and (v.at::timestamptz at time zone 'America/Detroit')::date = ${day}::date`;
  return Number(r.n);
}
// Emails sent from sendingAccount today in Eastern time, by hand or
// automatically, and automatic ones still scheduled for today. Null when it
// can't be counted, so the page shows nothing and nobody is stopped from
// sending. The savepoint keeps a failed count from breaking the caller's
// transaction, which Postgres would otherwise abort.
export const mailboxLimit = 50;
export type MailboxToday = { sent: number; scheduled: number; limit: number };
export async function mailboxToday(db: postgres.TransactionSql, now = new Date()): Promise<MailboxToday | null> {
  const day = eastern(now);
  try {
    return await db.savepoint(async (sp) => {
      const [r] = await sp`
        with gone as (
          select distinct coalesce(e.approval_id::text, a.id) as id from activities a
            left join enrollments e on e.contact_id = a.contact_id
            where a.kind = 'sent' and (a.occurred_at at time zone 'America/Detroit')::date = ${day}::date
        )
        select
          (select count(*)::int from hand_sends h,
            lateral (values (h.sent_1_at), (h.sent_2_at), (h.sent_3_at)) v(at)
            where (v.at at time zone 'America/Detroit')::date = ${day}::date) as hand,
          (select count(*)::int from gone) as automatic,
          (select count(*)::int from enrollments e
            where e.planned_day = ${day}::date and e.status in ('reserved', 'uncertain', 'active')
              and not exists (select 1 from activities a where a.kind = 'sent' and a.contact_id = e.contact_id)) as waiting,
          lower(sender->>'email') as mailbox
        from settings where id`;
      if (!r) return null;
      // A separate mailbox for the automatic list has its own limit.
      const shared = r.mailbox === sendingAccount;
      return {
        sent: r.hand + (await clearedSends(sp, day)) + (shared ? r.automatic : 0),
        scheduled: shared ? r.waiting : 0,
        limit: mailboxLimit,
      };
    });
  } catch {
    return null;
  }
}
// Expects hand_sends columns plus sender_name. `company.blocked` means the
// address or company is on the permanent do-not-contact list.
export type Standing = { stage: string; blocked: boolean; backupBlocked?: boolean };
export function mapHand(row: postgres.Row, actorId: string, company: Standing, now = new Date()): HandSend {
  const sent = [iso(row.sent_1_at), iso(row.sent_2_at), iso(row.sent_3_at)];
  const outcome = row.outcome ?? null;
  // Anything that takes the company out of Review also stops hand emails.
  const closed = company.blocked
    ? "On the do-not-contact list"
    : company.stage !== "Review"
      ? `Company is marked ${company.stage}`
      : "";
  const next = outcome || closed ? null : nextFollowUp(sent);
  const others: Colleague[] = (row.others ?? []).map((o: postgres.Row) => ({
    slot: Number(o.slot),
    fullName: String(o.full_name || o.first_name),
    personTitle: String(o.person_title),
    sentAt: iso(o.sent_1_at),
  }));
  const latest = others
    .flatMap((o) => o.sentAt ?? [])
    .sort()
    .at(-1);
  const gapEnds = latest && !sent[0] ? businessDay(eastern(new Date(latest)), personGap) : null;
  const waitUntil = gapEnds && gapEnds > eastern(now) ? gapEnds : null;
  const note = String(row.note);
  const spare = row.backup ?? null;
  let backup: Backup | null = null;
  if (
    // Companies with several people don't use backups.
    !others.length &&
    spare?.address &&
    spare.address !== row.address &&
    !closed &&
    !outcome &&
    !company.backupBlocked &&
    !row.backup_taken &&
    !note.includes(spare.address + " bounced")
  ) {
    const from = sent[2] ? businessDay(eastern(new Date(sent[2])), replyWindow) : null;
    const bounced = !row.address && note.includes(" bounced on ");
    const ready = !row.hold && (bounced || Boolean(from && from <= eastern(now)));
    backup = {
      ready,
      from,
      fullName: String(spare.fullName),
      title: String(spare.title ?? ""),
      address: ready ? String(spare.address) : "",
    };
  }
  const past: Past[] = (row.past ?? []).map(
    (p: { action: string; hand: HandSend; emails?: HandEmail[] }) => ({
      fullName: p.hand.fullName || p.hand.firstName,
      address: p.hand.address,
      sent: p.hand.sent,
      result: p.action === bouncedAction ? "bounced" : "no reply",
      emails: (p.emails ?? []).slice(0, p.hand.sent.filter(Boolean).length),
    }),
  );
  const state: HandState = backup?.ready
    ? "backup"
    : outcome || closed || sent[2]
      ? "done"
      : next
        ? next.day <= eastern(now)
          ? "followup"
          : "waiting"
        : row.approved_at
          ? waitUntil
            ? "spaced"
            : "send"
          : row.hold
            ? "hold"
            : row.address && row.first_name
              ? "approve"
              : "address";
  return {
    slot: Number(row.slot ?? 1),
    others,
    waitUntil,
    state,
    senderId: String(row.sender_id),
    senderName: String(row.sender_name),
    mine: row.sender_id === actorId,
    firstBatch: Boolean(row.first_batch),
    firstName: String(row.first_name),
    fullName: String(row.full_name),
    personTitle: String(row.person_title),
    address: String(row.address),
    note,
    hold: Boolean(row.hold),
    approvedAt: iso(row.approved_at),
    sent,
    next,
    outcome,
    mayBounce: Boolean(row.may_bounce),
    backup,
    past,
    closed,
    version: Number(row.version),
  };
}
// Every hand-sent email leaves from this mailbox, signed by the assigned VP.
export const sendingAccount = "mecgrecruitment@gmail.com";
// Gmail ignores an account that isn't signed in and opens the default one, so a
// plain link could send from someone's personal address. Google's account
// chooser asks for the right sign-in first. It cannot open delegated access.
function inSendingAccount(gmail: string) {
  return (
    "https://accounts.google.com/AccountChooser?" +
    new URLSearchParams({ Email: sendingAccount, service: "mail", continue: gmail })
  );
}
const mailbox = "https://mail.google.com/mail/?";
export function gmailLink(to: string, email: HandEmail) {
  const q = { authuser: sendingAccount, view: "cm", fs: "1", to, su: email.subject, body: email.body };
  return inSendingAccount(mailbox + new URLSearchParams(q));
}
export function threadLink(to: string) {
  return inSendingAccount(
    mailbox + new URLSearchParams({ authuser: sendingAccount }) + "#search/" + encodeURIComponent("to:" + to),
  );
}
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !/[\r\n\u0000-\u001f\u200b-\u200f\u202a-\u202e]/.test(s), "Remove hidden characters.");
const base = {
  id: z.string().min(1).max(60),
  slot: z.number().int().min(1).max(3).default(1),
  version: z.number().int().min(1),
};
export const handSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("recipient"),
    ...base,
    firstName: text(60),
    fullName: text(120),
    personTitle: text(200),
    address: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.union([z.literal(""), z.email("Enter a valid email address.").max(254)])),
    hold: z.boolean(),
  }),
  z.strictObject({ op: z.literal("approve"), ...base, shown: z.string().min(1).max(20000) }),
  z.strictObject({ op: z.literal("withdraw"), ...base }),
  z.strictObject({ op: z.literal("switch"), ...base }),
  z.strictObject({ op: z.literal("sent"), ...base, step: z.number().int().min(1).max(3) }),
  z.strictObject({ op: z.literal("undo"), ...base, step: z.number().int().min(1).max(3) }),
  z.strictObject({ op: z.literal("outcome"), ...base, outcome: z.enum(["replied", "declined", "bounced"]) }),
]);
export type HandCommand = z.infer<typeof handSchema>;
// What the sender read on screen, compared again when they approve.
export const shownText = (emails: HandEmail[]) => JSON.stringify(emails.map((e) => [e.subject, e.body]));

type Company = Standing & {
  hand: postgres.Row;
  emails: HandEmail[];
  // Checks a new address against the permanent do-not-contact list.
  blocks: (address: string) => Promise<boolean>;
};
// Runs inside a transaction that already set the actor and locked the company.
export async function applyHand(
  db: postgres.TransactionSql,
  actorId: string,
  company: Company,
  cmd: HandCommand,
  now = new Date(),
) {
  const old = company.hand;
  const hand = mapHand(old, actorId, company, now);
  need(hand.version === cmd.version, "This email was updated elsewhere. Reload and try again.", 409);
  need(cmd.op === "recipient" || hand.mine, `Only ${hand.senderName} can approve or record this email.`, 403);
  // Someone who replied can still ask us to stop.
  const stop = cmd.op === "outcome" && cmd.outcome === "declined" && hand.outcome === "replied";
  need(!hand.closed || cmd.op === "withdraw" || stop, `${hand.closed}. Don't email this company.`, 409);
  const next: Record<string, unknown> = {};
  let stage: string | null = null;
  switch (cmd.op) {
    case "recipient": {
      need(!hand.approvedAt, "Withdraw the approval before changing the recipient.");
      Object.assign(next, {
        first_name: cmd.firstName,
        full_name: cmd.fullName,
        person_title: cmd.personTitle,
        address: cmd.address,
        hold: cmd.hold,
      });
      // The person's note goes when someone replaces them or clears their hold. A
      // bounce stays on record, and the company's own hold reason is never touched.
      const settled = cmd.fullName !== hand.fullName || (hand.hold && !cmd.hold);
      if (settled && !hand.note.includes(" bounced on ")) next.note = "";
      if (cmd.address) {
        need(!(await company.blocks(cmd.address)), "This person or company asked not to be contacted.", 409);
        const [taken] =
          await db`select 1 from hand_sends where address=${cmd.address} and (mecg_id<>${cmd.id} or slot<>${hand.slot})`;
        need(!taken, "This address is already used for someone else.", 409);
      }
      break;
    }
    case "approve": {
      need(!hand.approvedAt, "This email is already approved.");
      need(!hand.hold, "This contact is on hold. Confirm the person first, then clear the hold.");
      need(hand.address && hand.firstName, "Add the person's first name and email address first.");
      need(!(await company.blocks(hand.address)), "This person or company asked not to be contacted.", 409);
      need(company.emails.length === 3, "The three emails are not ready.");
      need(
        !company.emails.some((e) => /\[[^\]]*\]|undefined/.test(e.subject + e.body)),
        "An email still has a blank to fill in.",
      );
      need(cmd.shown === shownText(company.emails), "The email changed. Reload and read it again.", 409);
      next.approved_at = now;
      next.approved = { to: hand.address, emails: company.emails };
      break;
    }
    case "withdraw":
      need(
        hand.approvedAt && !hand.sent[0],
        "Only an approved email that hasn't been sent can be withdrawn.",
      );
      next.approved_at = null;
      next.approved = null;
      break;
    case "switch": {
      const spare = old.backup;
      need(hand.backup?.ready, "The backup can't be used yet. Check that the first person is really done.");
      need(!(await company.blocks(spare.address)), "This person or company asked not to be contacted.", 409);
      // A new person starts again at email 1 and needs a fresh approval.
      Object.assign(next, {
        first_name: spare.firstName,
        full_name: spare.fullName,
        person_title: spare.title ?? "",
        address: spare.address,
        approved_at: null,
        approved: null,
        sent_1_at: null,
        sent_2_at: null,
        sent_3_at: null,
      });
      break;
    }
    case "sent": {
      need(hand.approvedAt, "Approve this email first.");
      need(!hand.outcome, "This conversation is closed.");
      need(hand.sent.filter(Boolean).length === cmd.step - 1, "Record the emails in order.");
      need(
        cmd.step > 1 || !hand.waitUntil,
        `Someone else at this company was emailed recently. Wait until ${hand.waitUntil}.`,
      );
      next[`sent_${cmd.step}_at`] = now;
      break;
    }
    case "undo":
      need(!hand.outcome, "This conversation is closed.");
      need(hand.sent.filter(Boolean).length === cmd.step, "Only the latest email can be undone.");
      next[`sent_${cmd.step}_at`] = null;
      break;
    case "outcome":
      need(hand.sent[0], "Record the first email as sent before its result.");
      need(!hand.outcome || stop, "This conversation is closed.");
      if (cmd.outcome === "bounced") {
        // The address was wrong, so the company needs a new one and a new approval.
        Object.assign(next, {
          approved_at: null,
          approved: null,
          sent_1_at: null,
          sent_2_at: null,
          sent_3_at: null,
          address: "",
          note: `${hand.address} bounced on ${eastern(now)}. ${hand.note}`.trim().slice(0, 1000),
        });
      } else {
        next.outcome = cmd.outcome;
        stage = cmd.outcome === "replied" ? "Replied" : "Opted out";
      }
      break;
  }
  const row = { ...next, version: hand.version + 1, updated_at: now } as Record<string, unknown>;
  if (row.approved) row.approved = db.json(row.approved as never);
  await db`update hand_sends set ${db(row as never)} where mecg_id=${cmd.id} and slot=${hand.slot}`;
  return {
    stage,
    suppress: stage === "Opted out",
    action: "Hand send: " + (cmd.op === "outcome" ? cmd.outcome : cmd.op),
    next,
  };
}
