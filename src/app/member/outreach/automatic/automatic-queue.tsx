"use client";

import { useEffect, useRef, useState } from "react";
import type { AutomaticCompany, AutomaticList } from "@/lib/outreach/automatic";

const api = "/api/member/outreach/automatic";
const views = [
  { key: "review", label: "To approve" },
  { key: "queued", label: "Approved, waiting for a day" },
  { key: "enrolled", label: "Scheduled" },
  { key: "sent", label: "Sent" },
  { key: "stopped", label: "Stopped" },
];
const primary =
  "inline-flex min-h-11 items-center rounded-xl bg-mecg-navy px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";
const secondary =
  "inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const pageSize = 50;

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    ...(body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "That didn’t work. Try again.");
  return data as T;
}

export default function AutomaticQueue({ initial }: { initial: AutomaticList }) {
  const [list, setList] = useState(initial);
  const [view, setView] = useState("review");
  const [shown, setShown] = useState(pageSize);
  const [selected, setSelected] = useState<string | null>(
    () => initial.rows.find((r) => r.state === "review")?.id ?? null,
  );
  const [company, setCompany] = useState<AutomaticCompany | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = list.rows.filter((r) => r.state === view);

  useEffect(() => {
    if (!selected) return;
    let current = true;
    call<AutomaticCompany>(`${api}?id=${encodeURIComponent(selected)}`)
      .then((c) => current && setCompany(c))
      .catch((e: Error) => current && setMessage({ text: e.message, bad: true }));
    return () => {
      current = false;
    };
  }, [selected]);
  // Never show one company's emails under another company's name.
  const open = company && company.id === selected ? company : null;

  async function act(work: () => Promise<unknown>, done: string, next?: string | null) {
    setBusy(true);
    setMessage(null);
    let failed = "";
    try {
      await work();
    } catch (e) {
      failed = (e as Error).message;
    }
    try {
      setList(await call<AutomaticList>(api));
      if (failed || next === undefined) {
        if (selected) setCompany(await call<AutomaticCompany>(`${api}?id=${encodeURIComponent(selected)}`));
      } else {
        setSelected(next);
        heading.current?.focus();
      }
    } catch (e) {
      failed ||= (e as Error).message;
    }
    setMessage({ text: failed || done, bad: !!failed });
    setBusy(false);
  }
  const approve = (c: AutomaticCompany) => {
    const at = rows.findIndex((r) => r.id === c.id);
    const next = rows[at + 1]?.id ?? rows.find((r) => r.id !== c.id)?.id ?? null;
    return act(
      () => call(api, { op: "approve", id: c.id, version: c.version, digest: c.digest }),
      `Approved ${c.name}.`,
      next,
    );
  };
  const status =
    list.stop === "requested"
      ? "Stopping. Apollo hasn’t confirmed yet."
      : list.stop === "confirmed" && list.paused
        ? "Stopped. Nothing is sending."
        : list.paused
          ? "Paused. No new companies will be emailed."
          : list.blockers.length
            ? "Not sending yet."
            : "Sending on business mornings, up to 50 emails a day.";

  return (
    <>
      <section
        aria-label="Sending status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm"
      >
        <div className="min-w-0">
          <p className="text-base font-semibold text-mecg-navy">{status}</p>
          {list.room && !list.paused && !list.blockers.length && <p className="mt-1 text-slate-700">{list.room}</p>}
          {list.blockers.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-slate-700">
              {list.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </div>
        {list.isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={() =>
                act(
                  () => call(api, { op: list.paused ? "resume" : "pause", version: list.version }),
                  list.paused ? "Sending resumed." : "Paused. Emails already scheduled in Apollo still go out.",
                )
              }
            >
              {list.paused ? "Resume sending" : "Pause new companies"}
            </button>
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-xl border border-danger/40 bg-white px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-wash disabled:opacity-50"
              disabled={busy || list.stop === "requested"}
              onClick={() => {
                if (window.confirm("Stop every automatic email, including any scheduled this morning?"))
                  void act(
                    () => call("/api/outreach/stop", {}),
                    "Stop requested. Reload in a minute to see Apollo confirm it.",
                  );
              }}
            >
              Stop all emails
            </button>
          </div>
        )}
      </section>

      <p role="status" className={`min-h-5 text-sm font-medium ${message?.bad ? "text-danger" : "text-slate-800"}`}>
        {message?.text}
      </p>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show companies">
        {views.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={view === v.key}
            className={view === v.key ? primary : secondary}
            onClick={() => {
              setView(v.key);
              setShown(pageSize);
              setSelected(list.rows.find((r) => r.state === v.key)?.id ?? null);
            }}
          >
            {v.label} ({list.counts[v.key] ?? 0})
          </button>
        ))}
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white lg:max-h-[70vh]">
          {rows.length === 0 && (
            <p className="p-4 text-sm text-slate-700">
              {view === "review"
                ? "Nothing to approve. Companies appear here once they have a verified address and a PDF."
                : "None yet."}
            </p>
          )}
          <ul>
            {rows.slice(0, shown).map((r) => (
              <li key={r.id} className="border-b border-slate-100">
                <button
                  type="button"
                  aria-current={selected === r.id}
                  className={`flex min-h-11 w-full items-baseline justify-between gap-3 px-4 py-2 text-left text-sm ${
                    selected === r.id ? "bg-slate-100 font-semibold text-mecg-navy" : "text-slate-800 hover:bg-slate-50"
                  }`}
                  onClick={() => setSelected(r.id)}
                >
                  <span className="min-w-0 break-words">{r.name}</span>
                  <span className="shrink-0 text-slate-600">
                    {r.plannedDay && r.state !== "review" ? r.plannedDay : r.score}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {rows.length > shown && (
            <button type="button" className={`m-3 ${secondary}`} onClick={() => setShown(shown + pageSize)}>
              Show more
            </button>
          )}
        </div>

        <section aria-label="Emails" aria-busy={!!selected && !open} className="min-w-0 space-y-4 text-sm">
          <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold text-mecg-navy focus:outline-none">
            {open ? open.name : selected ? "Loading…" : "Choose a company"}
          </h2>
          {open && (
            <>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-slate-800">
                <dt className="text-slate-600">To</dt>
                <dd className="break-words">{open.to || "No address"}</dd>
                <dt className="text-slate-600">From</dt>
                <dd className="break-words">{open.from}</dd>
                <dt className="text-slate-600">Signed by</dt>
                <dd className="break-words">{open.signer}</dd>
                <dt className="text-slate-600">Replies go to</dt>
                <dd className="break-words">{open.replyTo}</dd>
                <dt className="text-slate-600">Sends</dt>
                <dd>8 to 11 am on a business day, {open.zone.replace(/^.*\//, "").replaceAll("_", " ")} time</dd>
              </dl>
              {open.messages.map((m, i) => (
                <article key={i} className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="font-semibold text-slate-900">
                    {m.subject}
                  </h3>
                  <p className="mt-3 whitespace-pre-wrap break-words text-slate-800">{m.body}</p>
                </article>
              ))}
              {open.problems.length > 0 && (
                <ul className="list-disc rounded-xl border border-warning/30 bg-warning-wash p-4 pl-8 text-slate-900">
                  {open.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {view === "review" && (
                  <button
                    type="button"
                    className={primary}
                    disabled={busy || !list.canApprove || open.approved || open.problems.length > 0}
                    onClick={() => void approve(open)}
                  >
                    Approve
                  </button>
                )}
                {view === "queued" && list.isAdmin && (
                  <button
                    type="button"
                    className={secondary}
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => call(api, { op: "revoke", id: open.id, version: open.version }),
                        `Withdrew approval for ${open.name}.`,
                        null,
                      )
                    }
                  >
                    Withdraw approval
                  </button>
                )}
                {open.packetId && (
                  <a className={secondary} href={`${api}?packet=${open.packetId}`} target="_blank" rel="noopener noreferrer">
                    Open the PDF
                  </a>
                )}
              </div>
              {view === "review" && (
                <p className="text-slate-700">
                  {list.canApprove
                    ? "Approving sends this the next business morning if there’s room that day. Read the email and the PDF first. You can withdraw approval until then."
                    : "Only a board member on the outreach team can approve these."}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
