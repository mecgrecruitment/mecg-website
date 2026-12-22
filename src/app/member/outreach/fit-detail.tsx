"use client";
import { useEffect, useState } from "react";
import type { CompanyView, SummaryRow } from "../../../lib/outreach/contract.ts";
import { Action, Score, SourceLink, useDesk } from "./interface";
import { elapsed, formatDate, service } from "./grid-data";

export function waiting(row: SummaryRow) {
  return !!row.respondedAt && !row.handledAt && !row.outOfOffice && row.stage !== "Opted out";
}

function nextStep(row: SummaryRow) {
  if (waiting(row)) return "View reply";
  if (row.stage === "Bounced") return "Replace contact";
  if (["Call booked", "Scoped", "Won", "Lost"].includes(row.stage)) return "View project";
  if (row.approved && row.stage === "Approved") return "View approval";
  if (row.stage !== "Review") return "View history";
  if (row.reviewed) return "Check approval";
  if (row.tier === "H" || row.tier === "X" || row.tier === "Community") return "View evidence";
  if (!row.verified) return "Check contact";
  if (!row.hasPdf) return "Check packet";
  return "Review emails";
}

export function NextStep({ row }: { row: SummaryRow }) {
  const { w, open } = useDesk();
  const label = nextStep(row);
  const tab =
    label === "View reply" || label === "View history"
      ? "History"
      : label === "View project"
        ? "Project"
        : ["Check contact", "View evidence", "Replace contact"].includes(label)
          ? "Evidence"
          : "Sequence";
  return (
    <span className="ow-next">
      {waiting(row) && row.thread ? (
        <SourceLink url={row.thread}>Open reply</SourceLink>
      ) : (
        <button type="button" className="ow-link" onClick={() => open(row.id, tab)}>
          {label}
          <span aria-hidden="true"> →</span>
        </button>
      )}
      {waiting(row) && (
        <small className="ow-time">
          {elapsed(row.respondedAt, w.now)}
          {elapsed(row.respondedAt, w.now) === "Just now" ? "" : " waiting"}
        </small>
      )}
    </span>
  );
}

type Toggle = { row: SummaryRow; expanded: string; toggle: (id: string) => void };
export function FitButton({ row, expanded, toggle, compact = false }: Toggle & { compact?: boolean }) {
  const isOpen = expanded === row.id;
  return (
    <button
      type="button"
      className="ow-fit"
      aria-expanded={isOpen}
      aria-controls={isOpen ? "fit-" + row.id : undefined}
      aria-label={
        (isOpen ? "Hide" : "Show") +
        " evidence for " +
        row.name +
        (row.score === null ? "" : ", " + row.score + " points")
      }
      onClick={() => toggle(isOpen ? "" : row.id)}
    >
      {row.score === null || compact ? (
        <span className="ow-link">{compact && row.score !== null ? row.score + " pts" : "Why?"}</span>
      ) : (
        <Score row={row} />
      )}
    </button>
  );
}

export function FitDetail({ row, close }: { row: SummaryRow; close: () => void }) {
  const { w, service: requests, open } = useDesk();
  const [co, set] = useState<CompanyView | null>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    requests
      .send({ op: "company", id: row.id })
      .then((value) => {
        if (active) set(value as CompanyView);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [requests, row.id, row.version]);
  const result = co?.result;
  const r = co?.row.research;
  return (
    <section
      className="ow-fit-detail"
      id={"fit-" + row.id}
      aria-label={"Evidence for " + row.name}
      aria-live="polite"
    >
      <div className="ow-heading">
        <h3>{service(w, row.service)}</h3>
        <Action kind="quiet" onClick={close}>
          Close
        </Action>
      </div>
      {error ? (
        <p role="alert">The evidence couldn’t load. Reopen the score to try again.</p>
      ) : !r || !result ? (
        <p>Loading evidence…</p>
      ) : (
        <div className="ow-fit-pair">
          <div>
            {r.evidence.quote ? <blockquote>{r.evidence.quote}</blockquote> : <p>{result.reason}</p>}
            {r.evidence.url && (
              <p className="ow-meta">
                <SourceLink url={r.evidence.url} />
                {r.evidence.date ? " · " + formatDate(r.evidence.date, true) : ""}
              </p>
            )}
            {r.projectIdea && (
              <div className="ow-example">
                <h4>Project idea</h4>
                <p>{r.projectIdea}</p>
              </div>
            )}
            <div className="ow-actions">
              <Action onClick={() => open(row.id, "Evidence")}>Full record</Action>
              <NextStep row={row} />
            </div>
          </div>
          <div>
            {result.factors.length ? (
              result.factors.map((f) => (
                <div className="ow-factor" key={f.label}>
                  <div className="ow-heading">
                    <h4>{f.label}</h4>
                    <strong>
                      {f.points} / {f.max}
                    </strong>
                  </div>
                  <p className="ow-meta">{f.reason}</p>
                </div>
              ))
            ) : (
              <>
                <h4>Before review</h4>
                <ul className="ow-list">
                  {result.gate.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </>
            )}
            {!!result.gate.warnings.length && (
              <>
                <p className="ow-meta">Worth checking. These do not block the company.</p>
                <ul className="ow-list">
                  {result.gate.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
