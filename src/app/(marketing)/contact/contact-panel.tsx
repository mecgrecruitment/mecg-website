"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useLayoutEffect, useState } from "react";
import ContactForm from "./contact-form";

type Prefill = { subject: string; question: string };

// useSearchParams keeps only its nearest Suspense boundary out of the prerendered page. It sits alone here so the
// form itself is in the HTML and keeps anything typed before the page's script runs.
function ReadPrefill({ onRead }: { onRead: (prefill: Prefill) => void }) {
  const params = useSearchParams();
  const subject = params.get("subject")?.trim().slice(0, 150) ?? "";
  const question = params.get("question")?.trim().slice(0, 200) ?? "";
  useLayoutEffect(() => onRead({ subject, question }), [onRead, subject, question]);
  return null;
}

export default function ContactPanel() {
  const [{ subject, question }, setCurrent] = useState<Prefill>({ subject: "", question: "" });
  // The form starts over only when a link brings a new subject or question, never when the address is cleared.
  const [form, setForm] = useState<Prefill>({ subject: "", question: "" });
  const read = useCallback((next: Prefill) => {
    setCurrent(next);
    if (next.subject || next.question) setForm(next);
  }, []);

  return (
    <div id="message" className="contact-form-panel rush-contact-form">
      <Suspense fallback={null}><ReadPrefill onRead={read} /></Suspense>
      <h2 className="sr-only">Send us a message</h2>
      {question ? (
        <div className="rush-contact-question">
          <p>Your question{subject ? ` · ${subject.replace(/ project inquiry$/, "")}` : ""}</p>
          <p className="rush-display">{question}</p>
        </div>
      ) : null}
      <ContactForm
        key={JSON.stringify(form)}
        initialSubject={form.subject}
        initialMessage={form.question ? `Example question we started from: ${form.question}\n\n` : ""}
      />
    </div>
  );
}
