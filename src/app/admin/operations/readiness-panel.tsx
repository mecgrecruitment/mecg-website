"use client";

import { useEffect, useState } from "react";
import Link from "@/components/workspace-link";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { formatEasternDateTime } from "@/lib/date-time";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { configurationKeys, configurationLabels, parseReadiness, type Readiness } from "./readiness";

async function requestReadiness() {
  const { response, body } = await fetchJsonWithTimeout("/api/admin/operations", {
    cache: "no-store",
  }, 10_000, authorizedFetch);
  const result = parseReadiness(body, response.status);
  if (!result) throw new Error("Couldn’t verify the operation checks.");
  return result;
}

export default function ReadinessPanel({ cycleId }: { cycleId: string }) {
  const [result, setResult] = useState<Readiness | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void requestReadiness()
      .then((data) => { if (!cancelled) setResult(data); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setPending(false); });
    return () => { cancelled = true; };
  }, []);

  async function refresh() {
    if (pending) return;
    setPending(true);
    try {
      setResult(await requestReadiness());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  const issues = result ? configurationKeys.filter((key) => !result.configuration[key]).length + Number(!result.database.ok) : 0;
  return <div className="service-readiness">
    <div className="cycle-progress">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div aria-live="polite">
          <h2 className="text-xl font-semibold">
            {pending ? "Checking services…" : error ? "Check unavailable" :
              issues ? `${issues} ${issues === 1 ? "check needs" : "checks need"} attention` : "All configuration checks passed"}
          </h2>
          {result && <p className="mt-1 text-sm text-muted">
            {error || pending ? "Previous result" : "Checked"} · {formatEasternDateTime(result.checkedAt)}
          </p>}
        </div>
        <button type="button" onClick={refresh} disabled={pending} aria-busy={pending} className="button-secondary">
          {pending ? "Checking…" : "Run check again"}
        </button>
      </div>
      {error && <p role="alert" className="message-warning">
        Couldn’t confirm the latest checks. {result ? "The results below may be out of date." : "Try again after checking your connection and access."}
      </p>}
      {result && <>
        <dl className="service-check-list">
          <div><dt>Database access</dt>
            <dd data-attention={!result.database.ok || undefined}>{result.database.ok ? `Responded in ${result.database.latencyMs} ms` : "Connection failed"}</dd>
          </div>
          {configurationKeys.map((key) => <div key={key}>
            <dt>{configurationLabels[key]}</dt>
            <dd data-attention={!result.configuration[key] || undefined}>{result.configuration[key] ? "Configured" : "Missing configuration"}</dd>
          </div>)}
        </dl>
        <p className="mt-4 break-words text-xs text-muted">Check reference <code>{result.requestId}</code></p>
      </>}
    </div>
    <section className="cycle-progress">
      <h2 className="font-semibold">Email delivery</h2>
      <p className="mt-2 text-sm text-muted">Configuration checks don’t send mail. Check individual messages and the last worker run in Delivery.</p>
      <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-mecg-blue"
        href={withWorkspaceCycle("/admin/messages?view=delivery", cycleId)}>Check delivery →</Link>
    </section>
  </div>;
}
