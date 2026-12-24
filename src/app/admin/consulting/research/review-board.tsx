import {
  useImperativeHandle,
  type Ref,
  useRef,
  useState,
  useEffect,
} from "react";
import { Details } from "./details";
import { ReviewChecks, OtherDecision, downloadPrivate } from "./review-checks";
import { formatCount as count, restricted, type Row } from "./quality";
import {
  type ReviewTarget,
  canCheckFit,
  validStaffProof,
  fitChecks,
  needsRecheck,
  nextUnchecked,
  type Entry,
  type reviewSets,
  available,
  batchSize,
  decisions,
  type Audited,
  type Candidate,
  purposes,
  validCandidate,
  importReviews,
  saveReviews,
  type Decision,
  type ReviewLog,
} from "./review";

function SuggestSource({
  row,
  asOf,
  saved,
  busy,
  onSave,
}: {
  row: Audited;
  asOf: string;
  saved?: Candidate;
  busy: boolean;
  onSave: (candidate: Candidate) => void;
}) {
  const [error, setError] = useState(false);
  const lead = row.validation.refreshLead;
  const suggestion: Candidate | undefined =
    lead && lead.basis === "published"
      ? { purpose: "event", url: lead.url, published: lead.date }
      : undefined;
  return (
    <details className="propose-source">
      <summary>
        {saved ? "Review suggested source" : "Suggest a dated source"}
      </summary>
      <small>
        Save a public article from {row.domain} for a second check. Leave out
        personal details. This replaces the current decision and leaves the
        snapshot unchanged.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const candidate = {
            url: String(fields.get("url") || "").trim(),
            purpose: fields.get("purpose") as Candidate["purpose"],
            published: String(fields.get("published") || ""),
          };
          if (!validCandidate(row, candidate, asOf)) {
            setError(true);
            return;
          }
          setError(false);
          onSave(candidate);
        }}
      >
        {suggestion && validCandidate(row, suggestion, asOf) && (
          <button
            type="button"
            onClick={(event) => {
              const fields = event.currentTarget.form!.elements;
              (fields.namedItem("url") as HTMLTextAreaElement).value =
                suggestion.url;
              (fields.namedItem("published") as HTMLInputElement).value =
                suggestion.published;
              (fields.namedItem("purpose") as HTMLSelectElement).value =
                suggestion.purpose;
              setError(false);
            }}
          >
            Copy proposed update into form
          </button>
        )}
        <label>
          Reason to check
          <select name="purpose" defaultValue={saved?.purpose}>
            {Object.entries(purposes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Official article URL
          <textarea
            name="url"
            rows={2}
            inputMode="url"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={360}
            defaultValue={saved?.url}
            required
            autoComplete="off"
          />
        </label>
        <label>
          Published on
          <input
            type="date"
            name="published"
            defaultValue={saved?.published}
            max={asOf}
            required
          />
        </label>
        {error && (
          <p role="alert" className="caution">
            Enter a dated HTTPS article on {row.domain}. Use a direct page path
            without extra parameters, fragments or personal details.
          </p>
        )}
        <button type="submit" disabled={busy}>
          Save for verification
        </button>
      </form>
    </details>
  );
}

function CheckFit({
  row,
  asOf,
  saved,
  busy,
  onRecord,
}: {
  row: Audited;
  asOf: string;
  saved?: Candidate;
  busy: boolean;
  onRecord: (proof: Candidate) => void;
}) {
  const [error, setError] = useState(false);
  const reported = row.validation.staffing;
  const reference: Candidate | undefined =
    reported?.url && reported.published
      ? { url: reported.url, published: reported.published, purpose: "staff" }
      : undefined;
  return (
    <details className="propose-source check-fit">
      <summary>{saved ? "Review fit evidence" : "Check project fit"}</summary>
      <small>
        Only record this after checking all four points. A model note is
        insufficient. Leave any unresolved company on hold. This step grants no
        contact permission.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const proof: Candidate = {
            url: String(fields.get("staff-url") || "").trim(),
            published: String(fields.get("published") || ""),
            purpose: "staff",
          };
          if (!validStaffProof(row, proof, asOf)) {
            setError(true);
            return;
          }
          setError(false);
          onRecord(proof);
        }}
      >
        {fitChecks.map((text, i) => (
          <label className="fit-answer" key={text}>
            <input type="checkbox" name={"check-" + i} required />
            {text}
          </label>
        ))}
        {reference && validStaffProof(row, reference, asOf) && (
          <p>
            <a href={reference.url} target="_blank" rel="noreferrer">
              Check the company figure ↗
            </a>{" "}
            · {reference.published}
            <button
              type="button"
              onClick={(event) => {
                const fields = event.currentTarget.form!.elements;
                (fields.namedItem("staff-url") as HTMLTextAreaElement).value =
                  reference.url;
                (fields.namedItem("published") as HTMLInputElement).value =
                  reference.published;
                setError(false);
              }}
            >
              Copy source into form
            </button>
          </p>
        )}
        <label>
          Public staffing source on {row.domain}
          <textarea
            rows={2}
            inputMode="url"
            spellCheck={false}
            autoCapitalize="none"
            required
            name="staff-url"
            maxLength={360}
            autoComplete="off"
            defaultValue={saved?.url}
          />
        </label>
        <label>
          Publication date
          <input
            name="published"
            type="date"
            required
            defaultValue={saved?.published}
            max={asOf}
          />
        </label>
        {error && (
          <p className="caution" role="alert">
            Use a dated company article from the last year. Check the scope and
            publication date. Leave out contacts, personal pages and URL
            parameters.
          </p>
        )}
        <button className="research-primary" disabled={busy}>
          Record fit check
        </button>
      </form>
    </details>
  );
}

export type ReviewHandle = {
  refreshDay: () => void;
  show: (target: number | ReviewTarget, selection?: Row[]) => void;
};
export function Review({
  sets,
  log,
  setLog,
  asOf,
  snapshot,
  ref,
}: {
  sets: ReturnType<typeof reviewSets>;
  log: ReviewLog;
  setLog: (log: ReviewLog) => void;
  asOf: string;
  snapshot: string;
  ref: Ref<ReviewHandle>;
}) {
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState<ReviewLog>();
  const [last, setLast] = useState<{ row: Audited; previous?: Entry }>();
  const [selectionLabel, setSelectionLabel] = useState("Selected company list");
  const file = useRef<HTMLInputElement>(null);
  const header = useRef<HTMLHeadingElement>(null);
  const [selection, setSelection] = useState<Audited[]>([]);
  const options = selection.length
    ? [...sets, { key: "selection", label: selectionLabel, rows: selection }]
    : sets;
  const rows = sets[0].rows;
  const [group, setGroup] = useState(0);
  const [batch, setBatch] = useState(0);
  const [index, setIndex] = useState(0);
  const pool = options[group].rows;
  const batches = Math.ceil(pool.length / batchSize);
  const list = pool.slice(batch * batchSize, (batch + 1) * batchSize);
  const row = list[index];
  const reviewed = list.filter((r) => log.has(r.id)).length;
  const position = log.get(row.id);
  const totalBatches = Math.ceil(rows.length / batchSize);
  const remaining = rows.length - log.size;
  const recorded = rows.filter((r) => log.has(r.id));
  const due = recorded.filter((r) => needsRecheck(r, log.get(r.id)!, asOf));
  const current = recorded.filter(
    (r) => !needsRecheck(r, log.get(r.id)!, asOf),
  );
  const decisionsFor = (key: Decision) =>
    current.filter((r) => log.get(r.id)?.decision === key);
  const fits = decisionsFor("fitChecked").length;
  const supported = decisionsFor("supported").length + fits;
  const jump = nextUnchecked(pool, batch * batchSize + index, log);
  function openList(label: string, selected: Audited[]) {
    if (!selected.length) return;
    setSelection(selected);
    setSelectionLabel(label);
    setGroup(sets.length);
    setBatch(0);
    setIndex(0);
    setNotice(
      "Opened a copy of this list. Reopen it to include later decisions.",
    );
    setProblem("");
    header.current?.focus();
  }

  useImperativeHandle(
    ref,
    () => ({
      refreshDay() {
        // Only the recency queue can shrink overnight. Keep the same company
        // selected in the full list, even when the last recent item ages out.
        if (sets[group]?.key !== "priority") return;
        const offset = rows.findIndex((item) => item.id === row.id);
        setGroup(0);
        setBatch(Math.floor(offset / batchSize));
        setIndex(offset % batchSize);
        setNotice(
          "A new day started. The same company is open in the full directory.",
        );
      },
      show(target, list) {
        const selection = list?.filter((r): r is Audited => !!r.validation);
        const group = selection?.length
          ? sets.length
          : sets.findIndex((s) => s.key === target);
        const pool = selection || sets[group]?.rows;
        if (!pool?.length) return;
        if (selection) {
          setSelection(selection);
          setSelectionLabel("Selected company list");
        }
        const first =
          typeof target === "number"
            ? pool.findIndex((r) => r.id === target)
            : pool.findIndex((r) => !log.has(r.id));
        const offset = Math.max(0, first);
        setGroup(group);
        setBatch(Math.floor(offset / batchSize));
        setIndex(offset % batchSize);
        setNotice("");
        setProblem("");
      },
    }),
    [sets, log, group, row.id, rows],
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function move(offset: number) {
    if (offset < 0 || offset >= pool.length) return;
    setBatch(Math.floor(offset / batchSize));
    setIndex(offset % batchSize);
    header.current?.focus();
  }
  function record(decision: Decision, candidate?: Candidate) {
    setLast({ row, previous: position });
    const next = new Map(log);
    next.set(row.id, {
      id: row.id,
      version: row.validation.version,
      date: asOf,
      decision,
      ...(decision === "fitChecked"
        ? { staffProof: candidate }
        : candidate
          ? { candidate }
          : {}),
    });
    setLog(next);
    setDirty(true);
    setProblem("");
    const offset = list.findIndex((r, i) => i > index && !next.has(r.id));
    const unresolved =
      offset < 0 ? list.findIndex((r) => !next.has(r.id)) : offset;
    if (unresolved >= 0) move(batch * batchSize + unresolved);
    setNotice(
      unresolved < 0
        ? "Batch complete. Save your review file before continuing."
        : "Recorded for " + row.name + ". Save a file before leaving.",
    );
  }
  function restore() {
    if (!last) return;
    const next = new Map(log);
    if (last.previous) next.set(last.row.id, last.previous);
    else next.delete(last.row.id);
    setLog(next);
    setDirty(next.size > 0);
    setLast(undefined);
    const offset = pool.findIndex((r) => r.id === last.row.id);
    if (offset >= 0) move(offset);
    else {
      const index = rows.findIndex((r) => r.id === last.row.id);
      setGroup(0);
      setBatch(Math.floor(index / batchSize));
      setIndex(index % batchSize);
      header.current?.focus();
    }
    setProblem("");
    setNotice("Restored the previous decision for " + last.row.name + ".");
  }
  function undo() {
    setLast({ row, previous: position });
    const next = new Map(log);
    next.delete(row.id);
    setLog(next);
    setDirty(next.size > 0);
    setProblem("");
    setNotice("Removed the decision for this record.");
  }
  function download() {
    downloadPrivate(
      "MECG-reviews-" + asOf + "-" + log.size + ".json",
      saveReviews(log),
    );
    setDirty(false);
    setProblem("");
    setNotice(
      "Download requested. Keep the file private and check it saved before leaving.",
    );
  }
  async function merge(input: File) {
    setBusy(true);
    setNotice("");
    setProblem("");
    try {
      if (input.size > 4 * 1024 * 1024)
        throw Error("Choose a review file smaller than 4 MB.");
      const next = importReviews(await input.text(), rows, log, asOf, snapshot);
      setLog(next);
      setLast(undefined);
      setOther(undefined);
      setDirty(dirty || log.size > 0);
      const offset = pool.findIndex((r) => !next.has(r.id));
      if (offset >= 0) move(offset);
      setNotice(
        count(next.size) +
          " records now have decisions. Save a new file after merging reviews.",
      );
    } catch (err) {
      setProblem(
        err instanceof Error && !(err instanceof DOMException)
          ? err.message
          : "Could not open the review file.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="review-board">
      <section className="review-overview">
        <div>
          <h2>Review all {count(rows.length)} companies</h2>
          <p>
            {count(log.size)} {log.size === 1 ? "decision" : "decisions"} in
            this session · {count(remaining)} remaining · {count(supported)}{" "}
            supported · {count(fits)} fit checks
          </p>
          <small>
            Work through {totalBatches} batches in company ID order or choose
            one check across the directory. Save a private file to resume. No
            decisions are synced.
          </small>
        </div>
        <div className="research-actions">
          <input
            type="file"
            hidden
            accept=".json,application/json"
            aria-label="Private review file"
            ref={file}
            onChange={(event) => {
              const input = event.target.files?.[0];
              event.target.value = "";
              if (input) void merge(input);
            }}
          />
          <button disabled={busy} onClick={() => file.current?.click()}>
            {busy ? "Reading…" : "Load reviews"}
          </button>
          <button
            disabled={busy || !log.size}
            onClick={download}
            className="research-primary"
          >
            Save reviews{dirty ? " *" : ""}
          </button>
        </div>
      </section>
      {recorded.length > 0 && (
        <details className="review-method review-totals">
          <summary>
            Review decisions by result
            {due.length > 0
              ? " · " + count(due.length) + " due for recheck"
              : ""}
          </summary>
          <small>
            Open a list across all batches. Expired evidence stays in the file
            and is excluded from current support and fit counts.
          </small>
          <div className="review-links">
            {!!due.length && (
              <button
                disabled={busy}
                onClick={() => openList("Recheck evidence", due)}
              >
                Recheck evidence · {count(due.length)}
              </button>
            )}
            {(Object.keys(decisions) as Decision[]).map((key) => {
              const subset = decisionsFor(key);
              return subset.length ? (
                <button
                  key={key}
                  disabled={busy}
                  onClick={() => openList(decisions[key], subset)}
                >
                  {decisions[key]} · {count(subset.length)}
                </button>
              ) : null;
            })}
          </div>
        </details>
      )}
      <ReviewChecks
        {...{
          rows,
          log,
          asOf,
          snapshot,
          busy,
          setBusy,
          openList,
          other,
          setOther,
        }}
      />
      <details className="review-method">
        <summary>How to divide the work</summary>
        <p>
          Assign non-overlapping batches from All companies. Each covers up to
          50 records. Focused queues and the spot check reuse those same
          records.
        </p>
        <p>
          Compare names, ownership, dates and quotes against original sources.
          Older staff counts and job openings guide the next check. They cannot
          establish current size or a warm introduction.
        </p>
        <p>
          The spot check samples up to 20 dated ideas and 20 reviewed holds. It
          is a quality check, separate from formal fit approval. Each decision
          file includes record IDs, evidence versions, dates and reason codes.
          Source suggestions also include a public article URL, its date and the
          reason for the check. An optional fit check saves the dated staffing
          source and confirms all four checks in one decision. Load another file
          to combine decisions. Conflicting judgments require review.
        </p>
      </details>
      <div className="review-filters tools">
        <label>
          Review queue
          <select
            aria-label="Review queue"
            value={group}
            disabled={busy}
            onChange={(e) => {
              setGroup(Number(e.target.value));
              setBatch(0);
              setIndex(0);
              setNotice("");
            }}
          >
            {options.map((s, i) => (
              <option key={s.label} value={i} disabled={!s.rows.length}>
                {s.label} ({count(s.rows.length)})
              </option>
            ))}
          </select>
        </label>
        <label>
          Batch
          <select
            aria-label="Batch"
            disabled={busy}
            value={batch}
            onChange={(e) => {
              setBatch(Number(e.target.value));
              setIndex(0);
              setNotice("");
            }}
          >
            {Array.from({ length: batches }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} of {batches} ·{" "}
                {
                  pool
                    .slice(i * batchSize, (i + 1) * batchSize)
                    .filter((r) => log.has(r.id)).length
                }{" "}
                checked
              </option>
            ))}
          </select>
        </label>
        <label>
          Company
          <select
            aria-label="Company"
            disabled={busy}
            value={index}
            onChange={(e) => {
              setIndex(Number(e.target.value));
              setNotice("");
            }}
          >
            {list.map((r, i) => (
              <option key={r.id} value={i}>
                {i + 1}. {r.name}
                {log.has(r.id) ? " · Checked" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="review-step">
        <button
          disabled={index === 0 && batch === 0}
          onClick={() => move(batch * batchSize + index - 1)}
        >
          Previous
        </button>
        <h3 ref={header} tabIndex={-1}>
          Batch {batch + 1} · {reviewed} of {list.length} checked
        </h3>
        <button
          disabled={batch * batchSize + index >= pool.length - 1}
          onClick={() => move(batch * batchSize + index + 1)}
        >
          Next
        </button>
      </div>
      <div className="review-links">
        {jump >= 0 && jump !== batch * batchSize + index && (
          <button
            disabled={busy}
            onClick={() => {
              setNotice("");
              move(jump);
            }}
          >
            Next unchecked
          </button>
        )}
        {last && (
          <button disabled={busy} onClick={restore}>
            Undo last change · {last.row.name}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="caution">
          {problem}
        </p>
      )}
      <p role="status">{notice}</p>
      <div className="review-pair">
        <Details key={row.id} r={row} asOf={asOf} />
        <section className="review-verdict">
          <h3>Record a finding</h3>
          <p>
            Record {row.id} · {row.name}
          </p>
          {position && (
            <p className="flag">
              Saved in session · {decisions[position.decision]} ({position.date}
              )
            </p>
          )}
          <small>
            Check the original page before accepting a claim. No choice here
            approves contact.
          </small>
          {position && other?.has(row.id) && (
            <OtherDecision
              key={row.id}
              mine={position}
              other={other.get(row.id)!}
            />
          )}
          {position && needsRecheck(row, position, asOf) && (
            <p className="caution">
              Evidence expired since this decision. Verify it again before
              relying on the result.
            </p>
          )}
          {available(row, asOf).map((key) => (
            <button
              key={key}
              disabled={busy}
              aria-pressed={position?.decision === key}
              onClick={() => record(key)}
            >
              {decisions[key]}
            </button>
          ))}
          {canCheckFit(row, asOf) && (
            <CheckFit
              key={"fit-" + row.id + "-" + JSON.stringify(position?.staffProof)}
              row={row}
              asOf={asOf}
              saved={position?.staffProof}
              busy={busy}
              onRecord={(proof) => record("fitChecked", proof)}
            />
          )}
          {!restricted(row) && (
            <SuggestSource
              key={
                "source-" + row.id + "-" + JSON.stringify(position?.candidate)
              }
              row={row}
              asOf={asOf}
              saved={position?.candidate}
              busy={busy}
              onSave={(candidate) => record("candidate", candidate)}
            />
          )}
          {position && (
            <button onClick={undo} disabled={busy}>
              Remove decision
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
