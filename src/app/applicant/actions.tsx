"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckSavedChange, useApplicantChange } from "./use-applicant-change";

function BookingButton({ id, action }: { id: string; action: "rsvp" | "buddy" }) {
  const router = useRouter();
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const { save, pending, error, unknown } = useApplicantChange();
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (confirmed) confirmationRef.current?.focus();
  }, [confirmed]);

  async function book() {
    if (!await save({ path: action === "rsvp" ? "/api/applicant/rsvp" : "/api/applicant/buddy", data: { slotId: id } })) return;
    setConfirmed(true);
    const params = new URLSearchParams({ action, slot: id });
    router.replace(`/applicant?${params}`, { scroll: false });
  }

  if (unknown) return <CheckSavedChange />;
  if (confirmed) {
    return <p ref={confirmationRef} tabIndex={-1} role="status" className="text-sm font-semibold text-success">
      {action === "rsvp" ? "RSVP confirmed." : "Member chat booked."}
    </p>;
  }
  return (
    <div>
      <button type="button" className="button-secondary text-sm" disabled={pending} onClick={() => void book()}>
        {pending ? "Saving…" : action === "rsvp" ? "RSVP" : "Book chat"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

export function SlotButton({ id }: { id: string }) {
  return <BookingButton id={id} action="rsvp" />;
}

export function BuddyButton({ id }: { id: string }) {
  return <BookingButton id={id} action="buddy" />;
}

function initialOfferResponse(initialResponse: "ACCEPTED" | "DECLINED" | null): "accept" | "decline" | null {
  if (initialResponse === "ACCEPTED") return "accept";
  if (initialResponse === "DECLINED") return "decline";
  return null;
}

export function OfferButtons({ applicationId, initialResponse }: { applicationId: string; initialResponse: "ACCEPTED" | "DECLINED" | null }) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const declineRef = useRef<HTMLButtonElement>(null);
  const initiatorRef = useRef<HTMLButtonElement | null>(null);
  const { save, pending, error, clearError, unknown } = useApplicantChange();
  const [selected, setSelected] = useState<"accept" | "decline" | null>(null);
  const [responded, setResponded] = useState<"accept" | "decline" | null>(initialOfferResponse(initialResponse));

  useEffect(() => {
    if (selected) headingRef.current?.focus();
  }, [selected]);

  function choose(action: "accept" | "decline") {
    initiatorRef.current = action === "accept" ? acceptRef.current : declineRef.current;
    setSelected(action);
  }

  function cancel() {
    const initiator = initiatorRef.current;
    setSelected(null);
    clearError();
    requestAnimationFrame(() => initiator?.focus());
  }

  async function respond() {
    if (!selected || !await save({
      path: "/api/applicant/offer", data: { applicationId, accept: selected === "accept" },
    })) return;
    setResponded(selected);
    router.refresh();
  }

  if (unknown) return <CheckSavedChange />;
  if (responded === "accept") {
    return (
      <div className="mt-4 rounded-xl bg-mecg-orange/15 p-4 inset-ring inset-ring-mecg-orange/30">
        <p className="text-sm font-semibold text-mecg-navy">You&rsquo;re in.</p>
        <p className="mt-1 text-sm leading-6 text-muted">{"We've recorded your acceptance. Onboarding details will follow from the Board."}</p>
      </div>
    );
  }
  if (responded === "decline") {
    return (
      <div className="mt-4 rounded-xl bg-wash p-4 inset-ring inset-ring-line">
        <p className="text-sm leading-6 text-muted">{"We've recorded your decision to decline. Thank you for considering MECG."}</p>
      </div>
    );
  }

  return (
    <div className="mt-3">
      {selected ? (
        <div className="rounded-xl bg-wash p-4 inset-ring inset-ring-line-strong">
          <h3 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-mecg-orange focus-visible:ring-offset-2">
            Confirm {selected === "accept" ? "acceptance" : "decline"}
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted">
            You selected <strong>{selected === "accept" ? "Accept offer" : "Decline offer"}</strong>. This response cannot be changed in the portal.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={selected === "accept" ? "button-primary" : "button-secondary"} disabled={pending} onClick={() => void respond()}>
              {pending ? "Saving…" : selected === "accept" ? "Confirm acceptance" : "Confirm decline"}
            </button>
            <button type="button" className="button-secondary" disabled={pending} onClick={cancel}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button ref={acceptRef} type="button" className="button-primary" onClick={() => choose("accept")}>Accept offer</button>
          <button ref={declineRef} type="button" className="button-secondary" onClick={() => choose("decline")}>Decline</button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

const SCORE_OPTIONS = [
  { value: 5, label: "5 · Excellent" },
  { value: 4, label: "4 · Good" },
  { value: 3, label: "3 · Fair" },
  { value: 2, label: "2 · Poor" },
  { value: 1, label: "1 · Very poor" },
];

export function SurveyForm({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const { save, pending, error, unknown } = useApplicantChange();
  const [sent, setSent] = useState(false);
  const [score, setScore] = useState("");
  const [note, setNote] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!await save({ path: "/api/applicant/survey", data: { applicationId, score: Number(score), note } })) return;
    setSent(true);
    router.refresh();
  }

  if (unknown) return <CheckSavedChange />;
  if (sent) {
    return <p className="mt-4 text-sm text-muted">{"Thanks for the feedback. It's anonymous and goes straight to the Board."}</p>;
  }

  return (
    <form className="mt-4 flex flex-col gap-3" onSubmit={submit}>
      <label className="block text-sm font-medium">
        Anonymous process rating
        <select
          name="score"
          value={score}
          onChange={(event) => setScore(event.target.value)}
          required
          className="select-control mt-2"
        >
          <option value="" disabled>Select a rating</option>
          {SCORE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        What should MECG change?
        <textarea
          name="note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Optional"
          maxLength={2000}
          aria-describedby="survey-note-counter"
          className="mt-2 min-h-24 w-full rounded-xl bg-wash p-4 text-sm font-normal inset-ring inset-ring-line-strong outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_var(--color-mecg-orange)]"
        />
        <span id="survey-note-counter" className="mt-1 block text-xs font-normal text-muted" aria-live="polite">{note.length}/2000 characters</span>
      </label>
      <button type="submit" className="button-secondary w-fit disabled:cursor-not-allowed disabled:opacity-50" disabled={pending}>
        {pending ? "Sending…" : "Send feedback"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}

// WITHDRAWN was unreachable before rush.withdraw_application existed, so an
// applicant who wanted out had to email the board. Two steps rather than one,
// because this is not undoable and there is no way back into the cycle.
export function WithdrawButton({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const confirmRef = useRef<HTMLParagraphElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const { save, pending, error, clearError, unknown } = useApplicantChange();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const [withdrawn, setWithdrawn] = useState(false);

  async function withdraw() {
    if (!await save({ path: "/api/applicant/withdraw", data: { applicationId } })) return;
    setWithdrawn(true);
    router.refresh();
  }

  if (unknown) return <CheckSavedChange />;
  if (withdrawn) return <p role="status">Application withdrawn.</p>;
  if (!confirming) {
    return (
      <div className="mt-5">
        <button
          ref={openRef}
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline underline-offset-4 hover:text-mecg-navy"
        >
          Withdraw my application
        </button>
        {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-5 rounded-xl bg-white p-4 inset-ring inset-ring-line">
      <p ref={confirmRef} tabIndex={-1} className="text-sm font-semibold text-mecg-navy outline-none">
        Withdraw your application?
      </p>
      <p className="mt-1 text-sm leading-6 text-muted">
        This removes you from the rest of this cycle and cannot be undone. You can apply again in a future cycle.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => void withdraw()}
          className="inline-flex min-h-11 items-center rounded-full bg-danger px-4 text-sm font-semibold text-white disabled:opacity-55"
        >
          {pending ? "Withdrawing…" : "Yes, withdraw"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setConfirming(false);
            clearError();
            requestAnimationFrame(() => openRef.current?.focus());
          }}
          className="button-secondary text-sm"
        >
          Keep my application
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
