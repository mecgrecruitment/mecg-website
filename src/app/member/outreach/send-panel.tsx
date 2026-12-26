"use client";

import { useState } from "react";
import type { OutreachCompany } from "@/lib/outreach/fast";
import {
  gmailLink,
  personGap,
  replyWindow,
  sendingAccount,
  shownText,
  threadLink,
  type HandCommand,
  type HandState,
} from "@/lib/outreach/hand";

export const SEND_STATES: Array<{ value: HandState; label: string }> = [
  { value: "followup", label: "Follow-up due" },
  { value: "send", label: "Ready to send" },
  { value: "backup", label: "Switch to backup" },
  { value: "approve", label: "To approve" },
  { value: "address", label: "Needs an address" },
  { value: "spaced", label: "Wait to send" },
  { value: "waiting", label: "Waiting for a reply" },
  { value: "hold", label: "On hold" },
  { value: "done", label: "Finished" },
];
export const sendStateLabel = (state: HandState) => SEND_STATES.find((s) => s.value === state)!.label;

type Op = HandCommand extends infer C ? (C extends unknown ? Omit<C, "id" | "slot" | "version"> : never) : never;
const day = (value: string) =>
  new Date(value.length === 10 ? value + "T12:00:00Z" : value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/Detroit",
  });
const primary =
  "inline-flex min-h-11 items-center rounded-xl bg-mecg-navy px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";
const secondary =
  "inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

// Gmail can open another account, and the page can't see which one.
function AccountWarning() {
  return (
    <p className="rounded-lg border border-warning/30 bg-warning-wash p-3 text-slate-900">
      <strong>Before you send, check the From address.</strong> It must be{" "}
      <span className="break-words">{sendingAccount}</span>. If you don&apos;t see a From line, look for the address in
      the browser tab&apos;s title or under your Gmail profile picture. If it&apos;s your own address, or you can&apos;t
      tell, don&apos;t send. Sign in to the MECG account and open the draft again.
    </p>
  );
}

export default function SendPanel({
  company,
  saving,
  unsaved,
  onCommand,
}: {
  company: OutreachCompany;
  saving: boolean;
  unsaved: boolean;
  onCommand: (op: Op, message: string) => void;
}) {
  const hand = company.hand!;
  // The saved contact is person 1. Don't suggest them for a colleague, or once they were emailed.
  const contact =
    hand.slot > 1 || hand.past.some((p) => p.address === company.contact?.email) ? null : company.contact;
  const [firstName, setFirstName] = useState(hand.firstName || (contact?.name.split(" ")[0] ?? ""));
  const [fullName, setFullName] = useState(hand.fullName || (contact?.name ?? ""));
  const [personTitle, setPersonTitle] = useState(hand.personTitle || (contact?.title ?? ""));
  const [address, setAddress] = useState(hand.address || (contact?.email ?? ""));
  const [hold, setHold] = useState(hand.hold);

  const changed =
    firstName !== hand.firstName ||
    fullName !== hand.fullName ||
    personTitle !== hand.personTitle ||
    address !== hand.address ||
    hold !== hand.hold;
  const step = hand.sent.filter(Boolean).length + 1;
  const first = company.emails[0];
  const other = !hand.mine ? `Only ${hand.senderName} can approve and send this email.` : "";

  return (
    <section aria-label="Send" className="space-y-4 rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-mecg-navy">{sendStateLabel(hand.state)}</h3>
        <span className="text-slate-700">From {hand.senderName}</span>
      </div>
      {hand.note && <p className="text-slate-700">{hand.note}</p>}

      {hand.mayBounce && !hand.closed && !hand.outcome && (
        <p className="rounded-lg border border-warning/30 bg-warning-wash p-3 text-slate-900">
          <strong>This email may bounce.</strong> The company&apos;s mail server accepts any address, so nobody could
          confirm this one. Send only a few of these at a time, and stop if several bounce.
        </p>
      )}

      {hand.others.length > 0 && (
        <div className="space-y-1 rounded-lg border border-slate-300 bg-white p-3 text-slate-700">
          <p className="font-semibold text-slate-900">Also emailing at {company.name}</p>
          <ul className="space-y-1">
            {hand.others.map((o) => (
              <li key={o.slot}>
                {o.fullName}
                {o.personTitle && `, ${o.personTitle}`}. {o.sentAt ? `First email sent ${day(o.sentAt)}` : "Not emailed yet"}
              </li>
            ))}
          </ul>
          <p>
            Leave {personGap} business days between people. If anyone there replies or says no, stop emailing everyone.
          </p>
        </div>
      )}

      {hand.closed && !hand.outcome && (
        <p className="font-semibold text-danger">{hand.closed}. Don&apos;t email this company.</p>
      )}

      {!hand.approvedAt ? (hand.closed ? null : (
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            onCommand({ op: "recipient", firstName, fullName, personTitle, address, hold }, "Saved the recipient.");
          }}
        >
          <label className="font-medium text-slate-700">
            Full name
            <input className={field} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </label>
          <label className="font-medium text-slate-700">
            First name in the greeting
            <input className={field} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </label>
          <label className="font-medium text-slate-700">
            Job title
            <input className={field} value={personTitle} onChange={(e) => setPersonTitle(e.target.value)} />
          </label>
          <label className="font-medium text-slate-700">
            Work email
            <input
              className={field}
              type="email"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Not found yet"
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-slate-700">
            <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />
            Hold until this person is confirmed
          </label>
          <div className="sm:text-right">
            <button type="submit" disabled={saving || !changed} className={secondary}>
              Save recipient
            </button>
          </div>
        </form>
      )) : (
        <p className="text-slate-800">
          To <strong>{hand.fullName || hand.firstName}</strong>
          {hand.personTitle && `, ${hand.personTitle}`} at{" "}
          <span className="break-all font-mono">{hand.address}</span>. Approved {day(hand.approvedAt)}.
        </p>
      )}

      {hand.state === "approve" && (
        <div className="space-y-2">
          <p className="text-slate-700">
            Read all three emails below. Approving locks this text and recipient. It doesn&apos;t send anything.
          </p>
          <button
            type="button"
            disabled={saving || !hand.mine || changed || unsaved}
            className={primary}
            onClick={() =>
              onCommand({ op: "approve", shown: shownText(company.emails) }, `Approved ${company.name}. Send it below.`)
            }
          >
            Approve these emails
          </button>
          {(changed || unsaved) && <p className="text-slate-700">Save your changes first.</p>}
        </div>
      )}

      {hand.state === "spaced" && hand.waitUntil && (
        <div className="space-y-2">
          <p className="text-slate-800">
            <strong>Wait until {day(hand.waitUntil)} to email this person.</strong> Someone else at {company.name} was
            emailed recently.
          </p>
          <button
            type="button"
            disabled={saving || !hand.mine}
            className={secondary}
            onClick={() => onCommand({ op: "withdraw" }, "Approval withdrawn.")}
          >
            Withdraw approval
          </button>
        </div>
      )}

      {hand.state === "send" && (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-slate-700">
            {hand.others.some((o) => o.sentAt) && (
              <li>Check the MECG inbox. If anyone at {company.name} has replied, mark that on their entry and stop.</li>
            )}
            <li>
              Open the draft in Gmail. If Google asks, sign in as <strong className="break-words">{sendingAccount}</strong>.
            </li>
            <li>
              Attach <strong className="break-words">{company.packetFile}</strong>. The email says it is attached.
            </li>
            <li>Send it, then come back and mark it sent.</li>
          </ol>
          <AccountWarning />
          <div className="flex flex-wrap gap-2">
            {hand.mine && (
              <a
                href={gmailLink(hand.address, first)}
                target="_blank"
                rel="noopener noreferrer"
                className={primary}
              >
                Open in Gmail
              </a>
            )}
            <button
              type="button"
              disabled={saving || !hand.mine}
              className={secondary}
              onClick={() => onCommand({ op: "sent", step: 1 }, `Marked ${company.name} as sent.`)}
            >
              Mark as sent
            </button>
            <button
              type="button"
              disabled={saving || !hand.mine}
              className={secondary}
              onClick={() => onCommand({ op: "withdraw" }, "Approval withdrawn.")}
            >
              Withdraw approval
            </button>
          </div>
        </div>
      )}

      {hand.sent[0] && (
        <ul className="space-y-1 text-slate-700">
          {hand.sent.map((at, i) => at && <li key={i}>{`Email ${i + 1} sent ${day(at)}`}</li>)}
          {hand.next && <li>{`Email ${hand.next.step} is due ${day(hand.next.day)} if there is no reply`}</li>}
          {hand.outcome && <li>{hand.outcome === "replied" ? "They replied" : "They said no. Don’t contact them again"}</li>}
        </ul>
      )}

      {hand.state === "followup" && hand.next && (
        <div className="space-y-2">
          <p className="text-slate-700">
            Check the {sendingAccount} inbox for a reply first. If there is none, copy email {hand.next.step} and send it
            as a reply in the same thread.
          </p>
          <AccountWarning />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primary}
              onClick={() => void navigator.clipboard.writeText(company.emails[hand.next!.step - 1].body)}
            >
              Copy email {hand.next.step}
            </button>
            <a
              className={secondary}
              target="_blank"
              rel="noopener noreferrer"
              href={threadLink(hand.address)}
            >
              Find the thread
            </a>
            <button
              type="button"
              disabled={saving || !hand.mine}
              className={secondary}
              onClick={() => onCommand({ op: "sent", step: hand.next!.step }, `Marked email ${hand.next!.step} as sent.`)}
            >
              Mark email {hand.next.step} as sent
            </button>
          </div>
        </div>
      )}

      {hand.sent[0] && !hand.outcome && !hand.closed && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
          {(
            [
              ["replied", "They replied", "Marked as replied."],
              ["declined", "They said no", "Marked as do not contact."],
              ["bounced", "It bounced", "Cleared the address. Add a new one."],
            ] as const
          ).map(([outcome, label, message]) => (
            <button
              key={outcome}
              type="button"
              disabled={saving || !hand.mine}
              className={secondary}
              onClick={() => onCommand({ op: "outcome", outcome }, message)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={saving || !hand.mine}
            className={secondary}
            onClick={() => onCommand({ op: "undo", step: step - 1 }, `Email ${step - 1} is no longer marked sent.`)}
          >
            Undo “sent”
          </button>
        </div>
      )}
      {(hand.outcome === "replied" || (hand.closed && hand.sent[0] && !hand.outcome)) && (
        <button
          type="button"
          disabled={saving || !hand.mine}
          className={secondary}
          onClick={() => onCommand({ op: "outcome", outcome: "declined" }, "Marked as do not contact.")}
        >
          They asked us to stop
        </button>
      )}
      {hand.backup && (
        <div className="space-y-2 rounded-lg border border-slate-300 bg-white p-3">
          <p className="font-semibold text-slate-900">
            Backup: {hand.backup.fullName}
            {hand.backup.title && `, ${hand.backup.title}`}
          </p>
          {hand.backup.ready ? (
            <>
              <p className="text-slate-700">
                Check the {sendingAccount} inbox for a reply first. If there is none, you can switch to this person at{" "}
                <span className="break-all font-mono">{hand.backup.address}</span>. That starts again at email 1 and
                needs your approval.
              </p>
              <button
                type="button"
                disabled={saving || !hand.mine}
                className={secondary}
                onClick={() => onCommand({ op: "switch" }, "Switched to the backup. Read and approve the emails.")}
              >
                Switch to the backup
              </button>
            </>
          ) : (
            <p className="text-slate-700">
              <strong>Don&apos;t email this person yet.</strong> You can switch if the first person&apos;s email bounces
              {hand.backup.from
                ? `, or from ${day(hand.backup.from)} if they haven't replied.`
                : `, or ${replyWindow} business days after email 3 if they haven't replied.`}
            </p>
          )}
        </div>
      )}

      {hand.past.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-3 text-slate-700">
          <h4 className="font-semibold text-slate-900">Emailed before</h4>
          {hand.past.map((p, i) => (
            <details key={i}>
              <summary className="cursor-pointer">
                {p.fullName} at <span className="break-all font-mono">{p.address}</span>, {p.result}
                {p.sent[0] && `. Sent ${p.sent.flatMap((at) => (at ? [day(at)] : [])).join(", ")}`}
              </summary>
              {p.emails.map((e) => (
                <pre key={e.step} className="mt-2 whitespace-pre-wrap font-sans">
                  {e.body}
                </pre>
              ))}
            </details>
          ))}
        </div>
      )}
      {other && <p className="font-medium text-slate-700">{other}</p>}
    </section>
  );
}
