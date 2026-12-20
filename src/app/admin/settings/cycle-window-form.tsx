"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import FormField from "@/components/form-field";
import { detroitDateTimeToIso, formatDetroitDateTime } from "@/lib/detroit-date-time";
import { cycleStatusLabel } from "@/lib/labels";
import { requestCycleChange } from "./cycle-request";
import { formatEasternDateTime } from "@/lib/date-time";

export default function CycleWindowForm({
  cycleId,
  cycleStatus,
  revision,
  opensAt,
  closesAt,
}: {
  cycleId: string;
  cycleStatus: string;
  revision: string;
  opensAt: string | null;
  closesAt: string | null;
}) {
  const router = useRouter();
  const [expectedRevision, setExpectedRevision] = useState(revision);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [needsReload, setNeedsReload] = useState(false);
  const locked = !["DRAFT", "OPEN"].includes(cycleStatus);

  async function submit(form: HTMLFormElement) {
    if (pending || needsReload) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const data = new FormData(form);
      const opens = detroitDateTimeToIso(String(data.get("opensAt") ?? ""), opensAt ?? undefined);
      const closes = detroitDateTimeToIso(String(data.get("closesAt") ?? ""), closesAt ?? undefined);
      if (new Date(closes).getTime() <= new Date(opens).getTime()) {
        throw new Error("Applications must close after they open.");
      }
      const result = await requestCycleChange(cycleId, { action: "SET_CYCLE_WINDOW", expectedRevision, opensAt: opens, closesAt: closes });
      if (result.kind !== "saved") {
        setNeedsReload(result.kind !== "rejected");
        setError(result.reason);
        return;
      }
      setExpectedRevision(result.revision);
      setNotice("Application window saved in Detroit time.");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not save the application window.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="workspace-panel rounded-xl bg-paper p-5">
      <h2>Application window</h2>
      {locked ? <>
        <dl className="cycle-window">
          <div><dt>Opened</dt><dd>{opensAt ? formatEasternDateTime(opensAt) : "No start set"}</dd></div>
          <div><dt>Closed</dt><dd>{closesAt ? formatEasternDateTime(closesAt) : "No deadline set"}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-muted">Dates are locked for this phase ({cycleStatusLabel(cycleStatus)}).</p>
      </> : <>
        <p className="mt-2 text-sm text-muted">Use Detroit time. The cycle must also be open for applications.</p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(event.currentTarget);
          }}
        >
          <FormField
            label="Applications open"
            name="opensAt"
            type="datetime-local"
            required
            defaultValue={opensAt ? formatDetroitDateTime(opensAt) : ""}
            readOnly={needsReload}
            disabled={pending}
          />
          <FormField
            label="Applications close"
            name="closesAt"
            type="datetime-local"
            required
            defaultValue={closesAt ? formatDetroitDateTime(closesAt) : ""}
            readOnly={needsReload}
            disabled={pending}
          />
          {!needsReload && <div className="sm:col-span-2">
            <button type="submit" disabled={pending} className="button-primary">
              {pending ? "Saving…" : "Save application window"}
            </button>
          </div>}
        </form>
      </>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {needsReload && <button type="button" className="button-secondary mt-3" onClick={() => window.location.reload()}>Reload saved dates</button>}
      {notice && <p role="status" className="mt-3 text-sm text-success">{notice}</p>}
    </section>
  );
}
