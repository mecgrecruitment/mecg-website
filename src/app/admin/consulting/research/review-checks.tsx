import { useRef, useState } from "react";
import { formatCount as count } from "./quality";
import {
  compareReviews,
  decisions,
  drawSample,
  fitGroups,
  importReviews,
  perGroup,
  purposes,
  readSample,
  type Audited,
  type Entry,
  type ReviewLog,
} from "./review";

export function downloadPrivate(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OtherDecision({ mine, other }: { mine: Entry; other: Entry }) {
  const proof = other.candidate ?? other.staffProof;
  const original = mine.candidate ?? mine.staffProof;
  return (
    <details className="other-decision">
      <summary>Compare both decisions</summary>
      <p>
        Here · {decisions[mine.decision]} · {mine.date}
      </p>
      {original && (
        <small>
          <a href={original.url} target="_blank" rel="noreferrer">
            This source ↗
          </a>{" "}
          · {purposes[original.purpose]} · {original.published}
        </small>
      )}
      <p>
        Other file · {decisions[other.decision]} · {other.date}
      </p>
      {proof && (
        <small>
          <a href={proof.url} target="_blank" rel="noreferrer">
            Other source ↗
          </a>{" "}
          · {purposes[proof.purpose]} · {proof.published}
        </small>
      )}
      <small>
        Reopen the original sources. Any new decision changes only your session.
      </small>
    </details>
  );
}

export function ReviewChecks({
  rows,
  log,
  asOf,
  snapshot,
  busy,
  setBusy,
  openList,
  other,
  setOther,
}: {
  rows: Audited[];
  log: ReviewLog;
  asOf: string;
  snapshot: string;
  busy: boolean;
  setBusy: (value: boolean) => void;
  openList: (label: string, selected: Audited[]) => void;
  other: ReviewLog | undefined;
  setOther: (value: ReviewLog | undefined) => void;
}) {
  const [feedback, setFeedback] = useState("");
  const sampleFile = useRef<HTMLInputElement>(null);
  const comparisonFile = useRef<HTMLInputElement>(null);
  const groups = fitGroups(rows, log, asOf);
  const enough =
    groups.fits.length >= perGroup && groups.cuts.length >= perGroup;
  const comparison = other && compareReviews(rows, log, other, asOf);
  async function read(input: File, task: "sample" | "compare") {
    setBusy(true);
    setFeedback("");
    if (task === "compare") setOther(undefined);
    try {
      if (input.size > 4 * 1024 * 1024)
        throw Error("Choose a file smaller than 4 MB.");
      const raw = await input.text();
      if (task === "sample") {
        const picked = readSample(raw, rows, log);
        setOther(undefined);
        openList("Independent spot check", picked);
      } else {
        setOther(importReviews(raw, rows, new Map(), asOf, snapshot));
      }
    } catch (error) {
      setFeedback(
        error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : "Could not read that file.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="review-method">
      <summary>Independent spot check & comparison</summary>
      <p>
        Draw 20 current fit checks and 20 cuts at random. Cuts include confirmed
        restrictions and records with no clear project. The file holds the 40
        record IDs and evidence versions in mixed order. It leaves out your
        decisions.
      </p>
      <small>
        {count(groups.fits.length)} fit checks · {count(groups.cuts.length)}{" "}
        cuts available
      </small>
      <div className="review-links">
        <button
          disabled={busy || !enough}
          onClick={() => {
            downloadPrivate(
              "MECG-sample-" + asOf + ".json",
              drawSample(rows, log, asOf),
            );
            setFeedback(
              "Sample download requested. Keep it with this private snapshot.",
            );
          }}
        >
          Download random sample
        </button>
        <button disabled={busy} onClick={() => sampleFile.current?.click()}>
          Open sample
        </button>
        <input
          type="file"
          hidden
          ref={sampleFile}
          accept=".json,application/json"
          aria-label="Private sample file"
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void read(input, "sample");
          }}
        />
      </div>
      <p>
        A second reviewer opens the sample in a fresh copy and saves their own
        decisions. Compare that review file here before combining any work.
      </p>
      <div className="review-links">
        <input
          type="file"
          hidden
          ref={comparisonFile}
          accept=".json,application/json"
          aria-label="Comparison review file"
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void read(input, "compare");
          }}
        />
        <button
          disabled={busy || !log.size}
          onClick={() => comparisonFile.current?.click()}
        >
          Compare review file
        </button>
        {other && (
          <button disabled={busy} onClick={() => setOther(undefined)}>
            Clear comparison
          </button>
        )}
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {comparison && (
        <div className="review-comparison">
          <p role="status">
            {count(comparison.same.length)} exact{" "}
            {comparison.same.length === 1 ? "match" : "matches"} ·{" "}
            {count(comparison.decisions.length)}{" "}
            {comparison.decisions.length === 1
              ? "decision differs"
              : "decisions differ"}{" "}
            · {count(comparison.evidence.length)}{" "}
            {comparison.evidence.length === 1
              ? "source differs"
              : "sources differ"}{" "}
            · {count(comparison.old.length)} due for recheck ·{" "}
            {count(comparison.newRows.length)} only in the other file.
          </p>
          <small>
            The comparison updates as you work. Matching answers do not prove
            accuracy. No decisions have been imported.
          </small>
          <div className="review-links">
            {(
              [
                ["Different decisions", comparison.decisions],
                ["Different sources", comparison.evidence],
                ["Expired evidence", comparison.old],
              ] as const
            ).map(
              ([label, subset]) =>
                subset.length > 0 && (
                  <button
                    key={label}
                    disabled={busy}
                    onClick={() => openList(label, subset)}
                  >
                    {label} · {count(subset.length)}
                  </button>
                ),
            )}
          </div>
        </div>
      )}
    </details>
  );
}
