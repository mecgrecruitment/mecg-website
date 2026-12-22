"use client";
import { useEffect, useState } from "react";
import type { SummaryRow, Workspace } from "../../../lib/outreach/contract.ts";
import { maySend } from "../../../lib/outreach/vocabulary.ts";
import { followUpDateForReturn, localClock, returnDay, type ReturnOffset } from "../../../lib/outreach/schedule.ts";
import { Action, Block, Empty, Field, Submit, useDesk } from "./interface";
import { formatDate } from "./grid-data";
import { sendGroups, sendQueue, sendState, sendSteps, type SendState } from "./send-queue";
import { Messages } from "./sequence";

function Steps({ w, jump }: { w: Workspace; jump: (id: string) => void }) {
  const waiting = w.rows.filter((r) => r.stage === "Review" && r.tier === "A").length;
  return (
    <ol className="ow-steps" aria-label="Email pipeline">
      <li>
        <span className="ow-total">{waiting}</span> In review
      </li>
      {sendSteps.map((g) => {
        const rows = w.rows.filter((r) => sendState(r) === g.key);
        return (
          <li key={g.key} data-now={(g.act && rows.length > 0) || undefined}>
            {rows.length ? (
              <button type="button" onClick={() => jump(rows[0].id)}>
                <span className="ow-total">{rows.length}</span> {g.title}
              </button>
            ) : (
              <>
                <span className="ow-total">0</span> {g.title}
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
function Outbox({ rows }: { rows: SummaryRow[] }) {
  const { w, save, busy } = useDesk();
  if (!rows.length) return null;
  return (
    <section className="ow-outbox" aria-label="Going out">
      {rows.map((r) => {
        const isFollowUp =
          r.dispatch?.state === "sent" && ["requested", "sending"].includes(r.followUp?.state ?? "");
        const state = isFollowUp ? r.followUp!.state : r.dispatch!.state;
        return (
          <div key={r.id} className="ow-heading">
            <p>
              <strong>{r.name}</strong>{" "}
              {isFollowUp
                ? state === "sending"
                  ? "follow-up is sending. Apollo has it now."
                  : "follow-up is queued for " +
                    formatDate(r.followUp!.sendDay, true) +
                    " (8–11 am, recipient’s time)."
                : state === "sending"
                  ? "is sending. Apollo has it now."
                  : "is in the send queue. Emails leave between 8 and 11 am, recipient’s time."}
            </p>
            {state === "requested" && maySend(w.actor, r.approval) && (
              <Action
                disabled={busy}
                onClick={() =>
                  void save(
                    { op: isFollowUp ? "unsendFollowUp" : "unsend", id: r.id, version: r.version },
                    isFollowUp
                      ? "Cancelled. " + r.name + " follow-up was removed from the queue."
                      : "Cancelled. " + r.name + " was not emailed.",
                  )
                }
              >
                {isFollowUp ? "Undo follow-up" : "Undo send"}
              </Action>
            )}
          </div>
        );
      })}
    </section>
  );
}
function List({ rows, current, pick }: { rows: SummaryRow[]; current: string; pick: (id: string) => void }) {
  return (
    <>
      {sendGroups.map((g) => {
        const items = rows.filter((r) => sendState(r) === g.key);
        return items.length ? (
          <section key={g.key}>
            <h3>
              {g.title} <span className="ow-total">{items.length}</span>
            </h3>
            <ul>
              {items.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-current={r.id === current ? "true" : undefined}
                    onClick={() => pick(r.id)}
                  >
                    <strong>{r.name}</strong>
                    <span>
                      {g.key === "sent"
                        ? formatDate(r.dispatch!.sentAt)
                        : g.key === "followup" || g.key === "followup_queued"
                          ? formatDate(r.followUp?.sendDay ?? null, true)
                          : "Tier " + r.tier}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}
const guidance: Record<SendState, string> = {
  accept:
    "Read the three emails and open the packet. Accepting lets the worker prepare email 1 in Apollo. It doesn’t send anything.",
  preparing: "The worker is creating this draft in Apollo on the morning of the send date.",
  attach:
    "Apollo has the draft. Attach this exact PDF to it there. We can check that one file is attached, but not which one.",
  ready: "Checked against the approved copy. Sending email 1 also starts the two follow-ups.",
  requested: "Queued. You can still undo it.",
  sending: "Apollo has this email and is sending it.",
  followup:
    "Email 1 went out. Queue the return-to-work follow-up (Email 2) below, or set their OOO return date.",
  followup_queued: "Follow-up queued. It will reply in-thread between 8 and 11 am recipient local time.",
  sent: "Sent. Answers show up in Replies.",
  failed: "This email did not go out.",
  blocked: "The draft in Apollo doesn’t match what was approved. Fix it there or stop this contact.",
  hold: "This company replied, opted out or was paused, so email 1 is off.",
};
function Controls({ state, next }: { state: SendState; next: () => void }) {
  const { w, co, save, busy, offline, stale, service, navigate } = useDesk();
  const { row, digest, approvedPreview } = co!;
  const a = row.approval!;
  const mail = approvedPreview!;
  const allowed = maySend(w.actor, a);
  const off = busy || offline || stale;
  const matches = a.digest === digest;
  const clock = row.contact ? localClock(new Date(w.now), row.contact.zone) : null;
  const early = clock && (clock.day < mail.messages[0].day || clock.hour < 8);
  const blocked = !w.test && w.guard.blockers[0];
  return (
    <div className="ow-send-bar">
      <div>
        <p className="ow-send-to">
          To <strong>{mail.to}</strong>
        </p>
        <p className="ow-meta">{guidance[state]}</p>
        {row.dispatch?.problem && <p className="ow-warning">{row.dispatch.problem}</p>}
        {!matches && ["accept", "ready", "failed"].includes(state) && (
          <p className="ow-warning">This record changed after approval. It needs a new review.</p>
        )}
        {blocked && ["ready", "failed"].includes(state) && <p className="ow-warning">{blocked}</p>}
      </div>
      {state === "accept" && w.actor.principal && !a.senderApproverId && (
        <Action
          kind="primary"
          disabled={off || !matches}
          onClick={() =>
            void save(
              {
                op: "confirm",
                id: row.id,
                version: row.version,
                approval: a.id,
                digest,
                step: 1,
              },
              "Accepted. " + row.name + " moves to Preparing.",
              next,
            )
          }
        >
          Accept draft
        </Action>
      )}
      {state === "attach" && mail.pdf && (
        <div className="ow-actions">
          <a className="ow-link" href={service.file(mail.pdf.id, "packet")} target="_blank" rel="noreferrer">
            Get the PDF ↗
          </a>
          <a className="ow-link" href="https://app.apollo.io/" target="_blank" rel="noreferrer noopener">
            Open Apollo ↗
          </a>
        </div>
      )}
      {["ready", "failed"].includes(state) && allowed && (
        <Action
          kind="primary"
          disabled={off || !matches || !!blocked}
          onClick={() =>
            void save(
              {
                op: "send",
                id: row.id,
                version: row.version,
                approval: a.id,
                digest: a.digest,
              },
              early ? "Queued for 8 am, " + row.contact!.zone + " time." : "Sending to " + row.name + ".",
              next,
            )
          }
        >
          {state === "failed" ? "Try sending again" : early ? "Send at 8 am" : "Send email"}
        </Action>
      )}
      {["ready", "failed", "accept"].includes(state) && !allowed && (
        <p className="ow-meta">Only the account owner can do this step.</p>
      )}
      {["blocked", "hold"].includes(state) && (
        <Action onClick={() => navigate("Pipeline", row.id, "History")}>See what happened</Action>
      )}
    </div>
  );
}
function FollowUpControls({ next }: { next: () => void }) {
  const { w, co, save, busy, offline, stale } = useDesk();
  const { row } = co!;
  const a = row.approval;
  const f = row.followUp;
  const [retDay, setRetDay] = useState(f?.returnDay ?? returnDay);
  const [offset, setOffset] = useState<ReturnOffset>(f?.returnOffset ?? w.config.returnOffset ?? "next_business_day");
  if (!a || (row.dispatch?.state !== "sent" && !f)) return null;
  const allowed = maySend(w.actor, a);
  const leader = w.actor.role === "admin" || w.actor.role === "vp";
  const off = busy || offline || stale;
  const blocked = !w.test && w.guard.blockers[0];
  const computedDay = retDay ? followUpDateForReturn(retDay, offset) : null;
  const clock = row.contact ? localClock(new Date(w.now), row.contact.zone) : null;
  const early = f && clock && (clock.day < f.sendDay || clock.hour < 8);
  const canQueue =
    allowed &&
    row.dispatch?.state === "sent" &&
    f &&
    ["ready", "failed"].includes(f.state) &&
    !row.respondedAt &&
    !row.suppressed;
  const canEdit = leader && (!f || !["sending", "sent"].includes(f.state));
  return (
    <Block
      title="Return-to-work follow-up (Email 2)"
      detail={
        f
          ? f.state === "sent"
            ? "Sent " + formatDate(f.sentAt, true)
            : f.state === "skipped"
              ? "Skipped"
              : "Planned for " +
                formatDate(f.sendDay, true) +
                (f.source === "ooo"
                  ? " · OOO return"
                  : f.source === "manual"
                    ? " · Custom date"
                    : " · Holiday return wave")
          : "Planned for " + formatDate(co?.approvedPreview?.messages[1]?.day ?? w.guard.plan.days[1].day, true)
      }
    >
      <div className="ow-stack">
        {f?.problem && <p className="ow-warning">{f.problem}</p>}
        {row.enrollment?.outOfOffice && (
          <p className="ow-meta">
            Contact sent an Out-of-Office reply. Enter their return-to-work date below to send on their return
            day or the next business day.
          </p>
        )}
        <div className="ow-actions">
          {canQueue && (
            <Action
              kind="primary"
              disabled={off || !!blocked}
              onClick={() =>
                void save(
                  {
                    op: "sendFollowUp",
                    id: row.id,
                    version: row.version,
                    approval: a.id,
                    digest: a.digest,
                  },
                  early
                    ? "Follow-up queued for " + formatDate(f.sendDay, true) + " at 8 am."
                    : "Sending follow-up to " + row.name + ".",
                  next,
                )
              }
            >
              {f.state === "failed"
                ? "Retry follow-up"
                : early
                  ? "Queue for " + formatDate(f.sendDay, true) + " (8 am)"
                  : "Send follow-up now"}
            </Action>
          )}
          {f?.state === "requested" && allowed && (
            <Action
              disabled={off}
              onClick={() =>
                void save(
                  { op: "unsendFollowUp", id: row.id, version: row.version },
                  "Follow-up removed from the send queue.",
                )
              }
            >
              Undo follow-up
            </Action>
          )}
          {canEdit && f?.state !== "skipped" && (
            <Action
              disabled={off}
              onClick={() =>
                void save(
                  {
                    op: "skipFollowUp",
                    id: row.id,
                    version: row.version,
                    reason: "Skipped follow-up from Send view",
                  },
                  "Follow-up skipped for " + row.name + ".",
                )
              }
            >
              Skip follow-up
            </Action>
          )}
        </div>
        {canEdit && (
          <details open={row.enrollment?.outOfOffice || undefined}>
            <summary>
              {row.enrollment?.outOfOffice ? "Set OOO return-to-work date" : "Reschedule follow-up date"}
            </summary>
            <form
              className="ow-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!retDay) return;
                void save(
                  {
                    op: "scheduleFollowUp",
                    id: row.id,
                    version: row.version,
                    returnDay: retDay,
                    offset,
                    source: row.enrollment?.outOfOffice ? "ooo" : "manual",
                  },
                  "Follow-up scheduled for " + formatDate(followUpDateForReturn(retDay, offset), true) + ".",
                );
              }}
            >
              <Field label="Return-to-work date">
                <input
                  type="date"
                  required
                  min={returnDay}
                  value={retDay}
                  onChange={(e) => setRetDay(e.target.value)}
                />
              </Field>
              <Field label="When to send">
                <select value={offset} onChange={(e) => setOffset(e.target.value as ReturnOffset)}>
                  <option value="next_business_day">Next business day (recommended — avoids flood)</option>
                  <option value="same_day">Same day they return to work</option>
                </select>
              </Field>
              {computedDay && (
                <p className="ow-meta ow-wide">
                  Will send in-thread on <strong>{formatDate(computedDay, true)}</strong> (8–11 am{" "}
                  {row.contact?.zone || "local"} time).
                </p>
              )}
              <Submit>Save follow-up date</Submit>
            </form>
          </details>
        )}
      </div>
    </Block>
  );
}
function Attachment() {
  const { co, service } = useDesk();
  const pdf = co!.approvedPreview?.pdf;
  const [shown, show] = useState(false);
  if (!pdf) return null;
  return (
    <Block
      title="Attachment"
      detail={pdf.name + " · " + pdf.pages + " pages"}
      action={<Action onClick={() => show(!shown)}>{shown ? "Hide PDF" : "View PDF"}</Action>}
    >
      {shown && <iframe className="ow-pdf-frame" title={pdf.name} src={service.file(pdf.id, "packet")} />}
    </Block>
  );
}
export function Send({ id }: { id: string }) {
  const { w, co, navigate, reload, busy, panel } = useDesk();
  const queue = sendQueue(w);
  const moving = w.rows.filter((r) =>
    ["requested", "sending", "followup_queued"].includes(sendState(r) ?? ""),
  );
  const pick = (next: string) => navigate("Send", next, "Sequence");
  const at = queue.findIndex((r) => r.id === id);
  const row = queue[at];
  const state = co && co.row.id === id ? sendState(co.row) : null;
  // Someone is waiting on a send, or is attaching a file in Apollo right now.
  const active = !busy && !panel && (moving.length > 0 || queue.some((r) => sendState(r) === "attach"));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, 15000);
    return () => clearInterval(timer);
  }, [active, reload]);
  function next() {
    // Go to the next email that needs the same person, never back to this one.
    const rest = [...queue.slice(at + 1), ...queue.slice(0, at)];
    const target =
      rest.find((r) => sendState(r) === state) ??
      rest.find((r) => sendGroups.find((g) => g.key === sendState(r))?.act);
    if (target) setTimeout(() => pick(target.id), 0);
  }
  return (
    <section className="ow-section">
      <div className="ow-heading ow-title">
        <div>
          <h2>Send</h2>
          <p className="ow-meta">
            Read each approved email, then send it yourself. Nothing goes out without your click.
          </p>
        </div>
        {row && (
          <div className="ow-actions">
            <Action disabled={at < 1} onClick={() => pick(queue[at - 1].id)}>
              Previous
            </Action>
            <span className="ow-meta">
              {at + 1} of {queue.length}
            </span>
            <Action disabled={at >= queue.length - 1} onClick={() => pick(queue[at + 1].id)}>
              Next
            </Action>
          </div>
        )}
      </div>
      <Steps w={w} jump={pick} />
      <Outbox rows={moving} />
      {!queue.length ? (
        <Empty
          title="No approved emails yet"
          action={<Action onClick={() => navigate("Review")}>Open Review</Action>}
        >
          An email shows up here once Ayaan approves its sequence in Review.
        </Empty>
      ) : (
        <div className="ow-send">
          <nav className="ow-send-list" aria-label="Emails" data-open={!row || undefined}>
            <List rows={queue} current={id} pick={pick} />
          </nav>
          {!row ? (
            <Empty title="Choose an email">Pick a company from the list to read its email.</Empty>
          ) : !co || co.row.id !== id || !state ? (
            <p className="ow-loading">Loading the email…</p>
          ) : co.approvedPreview ? (
            <article className="ow-stack" aria-label={"Email to " + co.row.name}>
              <div className="ow-heading">
                <h3>{co.row.name}</h3>
                <button
                  type="button"
                  className="ow-link"
                  onClick={() => navigate("Pipeline", id, "Evidence")}
                >
                  Company record
                </button>
              </div>
              <Controls state={state} next={next} />
              <FollowUpControls next={next} />
              <Messages mail={co.approvedPreview} followUpDay={co.row.followUp?.sendDay} />
              <Attachment />
            </article>
          ) : (
            <Empty title="This approval was withdrawn">It needs a new review before it can be sent.</Empty>
          )}
        </div>
      )}
    </section>
  );
}
