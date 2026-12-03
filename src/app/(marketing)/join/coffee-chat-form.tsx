"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useRef, useState } from "react";

const FIELD = "mt-2 min-h-12 w-full rounded-xl border border-line-strong bg-white px-4 text-mecg-navy placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60";
const FAILED = "We couldn't send your request. Your answers are still here. Try again, or email mecg-board@umich.edu.";

// Asks the Board to pair a student with a member for a short chat before they apply.
export default function CoffeeChatForm() {
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const submitting = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setMessage("");
    setIsError(false);
    setPending(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch("/api/coffee-chats", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(["name", "email", "uniqname", "major", "topics", "availability"].map((key) => [key, data.get(key)]))),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok && body && typeof body === "object" && "ok" in body && body.ok === true) {
        form.reset();
        setSent(true);
        setMessage("Request sent. A member will email you to set a time, usually within a few days.");
      } else {
        setIsError(true);
        setMessage(!response.ok && body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : FAILED);
      }
    } catch {
      setIsError(true);
      setMessage(FAILED);
    } finally {
      window.clearTimeout(timer);
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={pending} className="rush-chat-form grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-semibold text-mecg-navy">
        Full name
        <input name="name" maxLength={120} autoComplete="name" required disabled={pending} className={FIELD} />
      </label>
      <label className="block text-sm font-semibold text-mecg-navy">
        Email
        <input name="email" type="email" maxLength={254} autoComplete="email" required placeholder="you@umich.edu" disabled={pending} className={FIELD} />
      </label>
      <label className="block text-sm font-semibold text-mecg-navy">
        Uniqname <span className="font-normal text-muted">optional</span>
        <input name="uniqname" maxLength={40} autoComplete="username" disabled={pending} className={FIELD} />
      </label>
      <label className="block text-sm font-semibold text-mecg-navy">
        Major <span className="font-normal text-muted">optional</span>
        <input name="major" maxLength={120} placeholder="Any major" disabled={pending} className={FIELD} />
      </label>
      <label className="block text-sm font-semibold text-mecg-navy sm:col-span-2">
        What would you like to ask? <span className="font-normal text-muted">optional</span>
        <textarea name="topics" maxLength={600} rows={3} placeholder="Projects, the time commitment, how rush works…" disabled={pending} className={`${FIELD} min-h-24 py-3`} />
      </label>
      <label className="block text-sm font-semibold text-mecg-navy sm:col-span-2">
        When are you free? <span className="font-normal text-muted">optional</span>
        <input name="availability" maxLength={300} placeholder="Weekday afternoons, Tuesdays after 3…" disabled={pending} className={FIELD} />
      </label>
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <button type="submit" disabled={pending} className="rush-button disabled:cursor-wait disabled:opacity-60">
          {pending ? "Sending…" : sent ? "Send another request" : "Request a coffee chat"}
        </button>
        <p className="text-sm text-muted">It’s informal and doesn’t count toward your application.</p>
      </div>
      <p role={isError ? "alert" : "status"} className={`min-h-5 text-sm sm:col-span-2 ${isError ? "text-mecg-orange-ink" : "font-semibold text-mecg-navy"}`}>{message}</p>
    </form>
  );
}
