"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/workspace-link";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { PIPELINE_STATUSES } from "@/lib/workflow";
import { applicationStatusLabel } from "@/lib/labels";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import {
  confirmedMessageReceipt, MAX_MESSAGE_RECIPIENTS, parseMessageReview, type MessageReview, type MessageReceipt,
} from "@/lib/message-contract";

type Phase = "edit" | "preview" | "review" | "send" | "unknown" | "read" | "done";

export default function ComposeForm({ cycleId, counts }: { cycleId: string; counts: Record<string, number> }) {
  const [statuses, setStatuses] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [phase, setPhase] = useState<Phase>("edit");
  const [review, setReview] = useState<MessageReview | null>(null);
  const [receipt, setReceipt] = useState<MessageReceipt | null>(null);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const focusMessage = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const total = statuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0);
  const busy = phase === "preview" || phase === "send" || phase === "read";
  const checking = phase === "unknown" || phase === "read";
  const history = withWorkspaceCycle("/admin/messages?view=history", cycleId);

  useEffect(() => {
    if (phase === "review" || phase === "done" || phase === "unknown") heading.current?.focus();
    if (phase === "edit" && focusMessage.current) {
      field.current?.focus();
      focusMessage.current = false;
    }
  }, [phase]);

  function edit(clear = false) {
    if (clear) {
      setStatuses([]);
      setSubject("");
      setMessage("");
    }
    setReview(null);
    setError("");
    setReceipt(null);
    focusMessage.current = true;
    setPhase("edit");
  }

  async function request(action: "review" | "send" | "read") {
    if (inFlight.current || (action !== "review" && !review)) return;
    inFlight.current = true;
    setPhase(action === "review" ? "preview" : action);
    setError("");
    const path = "/api/admin/messages";
    try {
      const { response, body } = action === "read"
        ? await fetchJsonWithTimeout(`${path}?${new URLSearchParams({ cycleId, reviewId: review!.reviewId })}`,
          { method: "GET", cache: "no-store" }, 12_000, authorizedFetch)
        : await fetchJsonWithTimeout(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action, cycleId, statuses, subject: subject.trim(), body: message.trim(),
            ...(action === "send" ? { reviewId: review!.reviewId, snapshot: review!.snapshot } : {}),
          }),
        }, action === "review" ? 15_000 : 60_000, authorizedFetch);
      if (!response.ok && (action === "review" || (action === "send" && [400, 401, 403, 412, 413].includes(response.status)))) {
        edit();
        setError(body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error : "Couldn’t confirm your recipient list. Review the message again.");
        return;
      }
      if (!response.ok) throw new Error("Unavailable");
      if (action === "review") {
        const snapshot = parseMessageReview(body);
        if (!snapshot || snapshot.recipients.some((r) => !statuses.includes(r.status))) throw new Error("Invalid review");
        setReview(snapshot);
        setSubject(subject.trim());
        setMessage(message.trim());
        setPhase("review");
        return;
      }
      const result = confirmedMessageReceipt(body, cycleId, review!);
      if (!result) throw new Error("Missing receipt");
      setReceipt(result);
      setPhase(result.accepted === result.total ? "done" : "unknown");
    } catch {
      if (action === "review") {
        setPhase("edit");
        setError("Couldn’t load your review. Your draft is here and no email was sent.");
      } else {
        setPhase("unknown");
        setError("The send couldn’t be confirmed. Check the record and the provider before starting another send.");
      }
    } finally {
      inFlight.current = false;
    }
  }

  if (review) return <section className="message-panel message-review" aria-labelledby="message-review-title">
    <header>
      <h2 id="message-review-title" tabIndex={-1} ref={heading}>
        {checking ? "Check this send" : phase === "done" ? "Provider accepted your messages" : "Review before sending"}
      </h2>
      <p>{review.recipients.length} individual {review.recipients.length === 1 ? "email" : "emails"}. Each applicant sees only their own address.</p>
    </header>
    {receipt && <p role="status" className={phase === "done" ? "message-confirmation" : "message-warning"}>
      {receipt.accepted} of {receipt.total} accepted by the provider.
      {receipt.recorded > receipt.accepted && ` ${receipt.recorded - receipt.accepted} unconfirmed.`}
      {receipt.total > receipt.recorded && ` ${receipt.total - receipt.recorded} without a recorded outcome.`}
      {" "}Inbox delivery is unconfirmed.
    </p>}
    {error && <p className="message-warning" role="alert">{error}</p>}
    <div className="message-review-body">
      <div>
        <p className="message-subject">{subject}</p>
        <p className="message-greeting">Hi {review.recipients[0].name},</p>
        <p className="whitespace-pre-wrap">{message}</p>
        <p className="message-note">Each email includes the applicant’s name and a link to their portal.</p>
      </div>
      <details open>
        <summary>Recipients · {review.recipients.length}</summary>
        <ul>{review.recipients.map((r) => <li key={r.email}>
          <strong>{r.name}</strong><span>{r.email}</span><span>{applicationStatusLabel(r.status)}</span>
        </li>)}</ul>
      </details>
    </div>
    <div className="message-buttons">
      {checking || phase === "done" ? <>
        {checking && <button type="button" className="button-secondary" disabled={busy} onClick={() => void request("read")}>
          {busy ? "Checking…" : "Check send status"}
        </button>}
        <Link href={history} className="button-secondary">Message history</Link>
        {phase === "done" && <button className="button-primary" type="button" onClick={() => edit(true)}>New message</button>}
        <span>Reference <code>{review.reviewId}</code></span>
      </> : <>
        <button type="button" className="button-secondary" disabled={busy} onClick={() => edit()}>Back to edit</button>
        <button type="button" className="button-primary" disabled={busy} aria-busy={busy} onClick={() => void request("send")}>
          {busy ? "Sending…" : `Send ${review.recipients.length} ${review.recipients.length === 1 ? "email" : "emails"}`}
        </button>
      </>}
    </div>
  </section>;

  return <form className="message-composer" onSubmit={(event) => {
    event.preventDefault();
    if (!busy && total && total <= MAX_MESSAGE_RECIPIENTS && subject.trim() && message.trim()) void request("review");
  }}>
    <fieldset className="message-panel message-audience" disabled={busy}>
      <legend className="sr-only">Application status</legend>
      <header>
        <h2>Recipients</h2>
        <p aria-live="polite">{total} {total === 1 ? "applicant" : "applicants"} selected</p>
      </header>
      {PIPELINE_STATUSES.map((status) => {
        const count = counts[status] ?? 0;
        return <label key={status} data-empty={!count || undefined}>
          <input type="checkbox" checked={statuses.includes(status)} disabled={!count} onChange={(event) => {
            const checked = event.target.checked;
            setStatuses((current) => checked ? [...current, status] : current.filter((item) => item !== status));
          }} />
          {applicationStatusLabel(status)} <span>{count}</span>
        </label>;
      })}
    </fieldset>
    <section className="message-panel message-draft">
      <header>
        <h2>Write an email</h2>
        <p>Review the exact names and addresses before sending.</p>
      </header>
      <label>Subject
        <input ref={field} name="subject" required disabled={busy} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label>Message
        <textarea name="body" required disabled={busy} rows={10} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>
      <p className="message-note">We add a personal greeting and a link to the applicant portal.</p>
      {error && <p className="message-warning" role="alert">{error}</p>}
      <div className="message-buttons">
        <button type="submit" className="button-primary"
          disabled={busy || !total || total > MAX_MESSAGE_RECIPIENTS || !subject.trim() || !message.trim()}>
          {busy ? "Checking recipients…" : "Review message"}
        </button>
        {!total && <span>Choose a stage with applicants.</span>}
        {total > MAX_MESSAGE_RECIPIENTS && <span>Choose up to {MAX_MESSAGE_RECIPIENTS} recipients.</span>}
      </div>
    </section>
  </form>;
}
