"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import FormField from "@/components/form-field";
import { CONTACT_FIELDS, contactErrors, parseContactErrors, type ContactErrors } from "@/lib/contact-validation";

const textareaClass = "mt-2 min-h-12 w-full rounded-xl bg-wash px-4 py-3 text-mecg-navy inset-ring inset-ring-line-strong outline-none focus:shadow-[inset_0_0_0_2px_var(--color-mecg-blue)]";

export default function ContactForm({ topic, initialSubject = "" }: { topic: "project" | "general"; initialSubject?: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<ContactErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const messageId = useId();
  const isProject = topic === "project";
  const deliveryError = isProject
    ? "Delivery could not be confirmed. Your answers are still here. Try sending again."
    : "Delivery could not be confirmed. Your answers are still here. Try again or email mecg-board@umich.edu.";

  function showErrors(fields: ContactErrors) {
    setErrors(fields);
    setStatus("error");
    setMessage("Check the highlighted fields and try again.");
  }
  useEffect(() => {
    if (status !== "error") return;
    const field = CONTACT_FIELDS.find((name) => errors[name]);
    const control = field ? formRef.current?.elements.namedItem(field) : null;
    // Effects run after the disabled fieldset has been unlocked by the commit.
    if (control instanceof HTMLElement) control.focus();
  }, [errors, status]);
  const submitting = useRef(false);
  const deliveryIntent = useRef<{ fingerprint: string; requestId: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const submitted = Object.fromEntries(new FormData(form));
    const fields = contactErrors({
      name: String(submitted.name ?? ""), email: String(submitted.email ?? ""),
      subject: String(submitted.subject ?? ""), message: String(submitted.message ?? ""),
    });
    if (Object.keys(fields).length) { showErrors(fields); return; }
    const values = [...CONTACT_FIELDS, "website"].map((name) => String(submitted[name] ?? "").trim());
    const fingerprint = JSON.stringify([topic, ...values]);
    if (deliveryIntent.current?.fingerprint !== fingerprint) {
      deliveryIntent.current = { fingerprint, requestId: crypto.randomUUID() };
    }
    const requestId = deliveryIntent.current.requestId;
    setErrors({});
    submitting.current = true;
    setStatus("sending");
    setMessage("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...submitted, topic, requestId }),
        signal: controller.signal,
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const fields = parseContactErrors(result && typeof result === "object" && "fields" in result ? result.fields : null);
        if (Object.keys(fields).length) { showErrors(fields); return; }
        setStatus("error");
        setMessage(result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : deliveryError);
        return;
      }
      if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) {
        setStatus("error");
        setMessage(deliveryError);
        return;
      }
      deliveryIntent.current = null;
      form.reset();
      setStatus("sent");
      setMessage(isProject ? "Inquiry sent. The MECG consulting team will reply by email." : "Message sent. The MECG board will reply by email.");
    } catch {
      setStatus("error");
      setMessage(deliveryError);
    } finally { window.clearTimeout(timer); submitting.current = false; }
  }

  return (
    <form className="public-contact-form" ref={formRef} onSubmit={submit} aria-busy={status === "sending"}>
      <fieldset disabled={status === "sending"} className="m-0 min-w-0 border-0 p-0">
      <div className="grid gap-6 sm:grid-cols-2">
        <FormField label="Name" name="name" error={errors.name} autoComplete="name" required maxLength={100} />
        <FormField label="Email" name="email" error={errors.email} type="email" autoComplete="email" required maxLength={254} />
      </div>
      <div className="mt-6">
        <FormField label={isProject ? "Project subject" : "Subject"} name="subject" defaultValue={initialSubject} error={errors.subject} required maxLength={150} />
      </div>
      <label htmlFor={messageId} className="mt-6 block text-sm font-medium">{isProject ? "Project details" : "Message"}</label>
      <p id={`${messageId}-help`} className="mt-2 text-sm leading-6 text-muted">{isProject ? "Include your organization, the decision you’re facing, and any deadline." : "Tell us what you need help with."}</p>
      <textarea id={messageId} name="message" aria-invalid={!!errors.message} aria-describedby={`${messageId}-help${errors.message ? ` ${messageId}-error` : ""}`} required minLength={10} maxLength={5000} rows={5} className={textareaClass} />
      {errors.message && <p id={`${messageId}-error`} className="mt-2 text-sm text-danger">{errors.message}</p>}
      <label className="absolute -left-2500 top-auto size-px overflow-hidden" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </fieldset>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={status === "sending"} className="button-primary">{status === "sending" ? "Sending…" : isProject ? "Send project inquiry" : "Send message"}</button>
        <p role={status === "error" ? "alert" : "status"} className={`text-sm ${status === "error" ? "text-danger" : "text-muted"}`}>{message}</p>
      </div>
    </form>
  );
}
