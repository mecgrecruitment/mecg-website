"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { EVENT_KINDS } from "@/lib/workflow";
import { parseEventRows, type ImportedEvent } from "@/lib/event-import";
import { runAction } from "@/lib/run-action";
import { formatEasternDateTime } from "@/lib/date-time";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import OperationNotice from "@/components/operation-notice";

type RowState = { status: "waiting" | "creating" | "done" | "failed"; detail?: string; id?: string };

// Status and kind follow the row's content, so editing the pasted text keeps created rows created.
const rowKey = (event: ImportedEvent) => JSON.stringify([event.name, event.date, event.endsAt, event.location]);

// Paste the rush calendar straight from the sheet. Each row becomes a published event with a
// check-in window from 30 minutes before the start to the end, created one at a time.
export default function BulkImport({ cycleId, defaultYear }: { cycleId: string; defaultYear: number }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [year, setYear] = useState(defaultYear);
  const [visibility, setVisibility] = useState("PUBLIC");
  const [kinds, setKinds] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const parsed = useMemo(() => parseEventRows(text, year), [text, year]);
  const created = parsed.events.filter((event) => rows[rowKey(event)]?.status === "done").length;
  const finished = parsed.events.length > 0 && created === parsed.events.length;

  async function createAll() {
    setRunning(true);
    setError("");
    for (const event of parsed.events) {
      const key = rowKey(event);
      if (rows[key]?.status === "done") continue;
      setRows((current) => ({ ...current, [key]: { status: "creating" } }));
      const result = await runAction("/api/admin/events", payloadFor(event), "Could not create this event.", { timeoutMs: 20_000 });
      const id = result.ok ? (result.body as { id?: string } | null)?.id : undefined;
      setRows((current) => ({ ...current, [key]: result.ok ? { status: "done", id } : { status: "failed", detail: result.error } }));
      if (!result.ok) setError("Some events were not created. Fix them and press Create again; finished rows are skipped.");
    }
    setRunning(false);
    router.refresh();
  }

  function payloadFor(event: ImportedEvent) {
    return {
      cycleId, name: event.name, kind: kinds[rowKey(event)] ?? event.kind, location: event.location, visibility,
      date: event.date, endsAt: event.endsAt, checkinOpensAt: event.checkinOpensAt, checkinClosesAt: event.checkinClosesAt,
    };
  }

  return (
    <section className="workspace-panel" aria-labelledby="bulk-import-title">
      <h2 id="bulk-import-title" className="text-base font-semibold">Paste the rush calendar</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        Copy rows from the calendar sheet: Date, Event, Time, Location. Tabs, pipes, or wide spaces between columns all work, and a header row is skipped.
        Times are Detroit time. Check-in opens 30 minutes before each event and closes when it ends.
      </p>
      <label className="mt-4 block text-sm font-medium">
        Rows
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={7}
          spellCheck={false}
          placeholder={"Wed Jan 13\tUnion Winterfest\t4–7 PM\tMichigan Union\nWed Jan 20\tMass Meeting\t7:30–9 PM\tChesebrough Auditorium"}
          className="field-control mt-2 min-h-32 py-3 font-mono text-sm"
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-4">
        <label className="block text-sm font-medium">
          Year
          <input type="number" min={2024} max={2100} value={year} onChange={(event) => setYear(Number(event.target.value) || defaultYear)} className="field-control mt-2 w-28 text-sm" />
        </label>
        <label className="block text-sm font-medium">
          Visibility
          <select value={visibility} onChange={(event) => setVisibility(event.target.value)} className="select-control mt-2 text-sm">
            <option value="PUBLIC">Public (shows on /join)</option>
            <option value="INVITE">Invite only</option>
            <option value="INTERNAL">Internal / check-in only</option>
          </select>
        </label>
      </div>

      {parsed.problems.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 rounded-xl bg-mecg-orange/15 p-3 text-sm text-mecg-orange-ink inset-ring inset-ring-mecg-orange/30" aria-label="Rows that need fixing">
          {parsed.problems.map((problem) => <li key={problem.line}>Line {problem.line}: {problem.problem}</li>)}
        </ul>
      )}

      {parsed.events.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Events to create</caption>
            <thead className="text-xs text-muted">
              <tr><th className="py-2 pr-3 font-medium">Event</th><th className="py-2 pr-3 font-medium">When</th><th className="py-2 pr-3 font-medium">Kind</th><th className="py-2 font-medium">Status</th></tr>
            </thead>
            <tbody>
              {parsed.events.map((event) => {
                const key = rowKey(event);
                const row = rows[key];
                return (
                  <tr key={event.line} className="border-t border-line align-top">
                    <td className="py-2 pr-3"><span className="font-medium text-mecg-navy">{event.name}</span>{event.location ? <span className="block text-xs text-muted">{event.location}</span> : null}</td>
                    <td className="py-2 pr-3 tabular text-muted">{formatEasternDateTime(event.date)}</td>
                    <td className="py-2 pr-3">
                      <select aria-label={`Kind for ${event.name}`} value={kinds[key] ?? event.kind} onChange={(change) => setKinds((current) => ({ ...current, [key]: change.target.value }))} disabled={row?.status === "done"} className="select-control text-sm">
                        {EVENT_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </td>
                    <td className="py-2 text-xs" aria-live="polite">
                      {row?.status === "done" ? (row.id ? <a href={withWorkspaceCycle(`/admin/events/${row.id}`, cycleId)} className="font-semibold text-mecg-blue underline underline-offset-2">Created</a> : "Created")
                        : row?.status === "creating" ? "Creating…"
                        : row?.status === "failed" ? <span className="text-danger">{row.detail}</span>
                        : <span className="text-muted">Ready</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <OperationNotice kind="error">{error}</OperationNotice>
      {finished ? (
        <p className="mt-4 text-sm font-semibold text-mecg-navy" role="status">{created} event{created === 1 ? "" : "s"} created. Open one to show its check-in QR code.</p>
      ) : (
        <button type="button" onClick={createAll} disabled={running || parsed.events.length === 0} className="button-primary mt-4">
          {running ? "Creating…" : parsed.events.length ? `Create ${parsed.events.length} event${parsed.events.length === 1 ? "" : "s"}` : "Create events"}
        </button>
      )}
    </section>
  );
}
