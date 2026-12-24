"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Details } from "./details";
import { Review, type ReviewHandle } from "./review-board";
import {
  reviewSets,
  decisions,
  type ReviewLog,
  type ReviewTarget,
} from "./review";
import { Goals } from "./goals";
import { CampaignResults, ResponseReport } from "./response-report";
import type { Outcome } from "./outcomes";
import {
  formatCount as number,
  archiveLabels,
  campusLabels,
  queueNames,
  researchQueues,
  services,
  todayUTC,
  sourceCheck,
  type Data,
  type Queue,
  restricted,
  type Row,
} from "./quality";

const labels = [
  "All companies",
  "Old A/B shortlist",
  "Dated ideas",
  "Background",
  "Needs review",
  "Holds & exclusions",
];

function scope(r: Row, i: number, asOf: string) {
  if (i === 0) return true;
  if (i === 1) return r.short;
  if (i === 5) return restricted(r);
  if (restricted(r)) return false;
  if (i === 2) return sourceCheck(r, asOf).dated;
  if (i === 3) return r.state === "Background";
  return (
    ["Source found", "Archive only", "No evidence", "Unavailable"].includes(
      r.state,
    ) ||
    (r.state === "Opportunity" && !sourceCheck(r, asOf).dated)
  );
}
type View = "Companies" | "Goals" | "Review" | "Replies";

export default function Directory({
  encoded,
  start = "Companies",
  initialCompany,
}: {
  encoded: string;
  start?: View;
  initialCompany?: number;
}) {
  const [data, load] = useState<Data>(),
    [asOf, setAsOf] = useState(""),
    [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    async function read() {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const result = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
      if (active) {
        setAsOf(todayUTC());
        load(result);
      }
    }
    read().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [encoded]);
  const [records, setRecords] = useState<Outcome[]>([]);
  const [log, setLog] = useState<ReviewLog>(new Map());
  const [view, setView] = useState<View>(initialCompany ? "Companies" : start);
  const [showFilters, setShowFilters] = useState(true);
  const [q, search] = useState(initialCompany ? "#" + initialCompany : ""),
    [group, setGroup] = useState<Queue | number>(0),
    [state, filter] = useState(""),
    [service, setService] = useState(""),
    [id, pick] = useState<number>(),
    [page, go] = useState(0);
  const queues = useMemo(
    () => data && researchQueues(data.rows, asOf),
    [data, asOf],
  );
  const sets = useMemo(
    () =>
      data && labels.map((_, i) => data.rows.filter((r) => scope(r, i, asOf))),
    [data, asOf],
  );
  const audited = useMemo(
    () =>
      data?.rows
        .filter(
          (r): r is Row & { validation: NonNullable<Row["validation"]> } =>
            !!r.validation,
        )
        .sort((a, b) => a.id - b.id) || [],
    [data],
  );
  const checks = useMemo(() => reviewSets(audited, asOf), [audited, asOf]);
  const reviewBoard = useRef<ReviewHandle>(null);
  const switcher = useRef<HTMLDivElement>(null);

  // A private copy can stay open for days. Recompute dates on UTC rollover
  // and after the device wakes up, without losing saved or pending decisions.
  useEffect(() => {
    if (!asOf) return;
    function updateDay() {
      const today = todayUTC();
      if (today === asOf) return;
      reviewBoard.current?.refreshDay();
      setAsOf(today);
      go(0);
      pick(undefined);
    }
    const midnight = Date.parse(asOf + "T00:00:00Z") + 86400000;
    const timer = window.setTimeout(
      updateDay,
      Math.max(0, midnight - Date.now() + 50),
    );
    document.addEventListener("visibilitychange", updateDay);
    window.addEventListener("focus", updateDay);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", updateDay);
      window.removeEventListener("focus", updateDay);
    };
  }, [asOf]);

  if (!data || !queues || !sets)
    return (
      <p role="status">
        {error
          ? "Unable to open this snapshot. Try a current browser."
          : "Opening research…"}
      </p>
    );

  if (data.retainThrough && asOf > data.retainThrough)
    return (
      <div className="directory" role="alert">
        <h2>This research copy has expired</h2>
        <p>
          The retention period ended on {data.retainThrough} UTC. Delete this
          copy and its review files. Ask the board for a current export.
        </p>
      </div>
    );
  const { stats } = data;
  const views: View[] = audited.length
    ? ["Companies", "Goals", "Review", "Replies"]
    : ["Companies", "Goals", "Replies"];
  const selected = typeof group === "number" ? sets[group] : queues[group];
  const query = q.toLowerCase().trim();
  const exactId = /^#([1-9][0-9]*)$/.exec(query)?.[1];
  const list = selected.filter(
    (r) =>
      (!state || r.state === state) &&
      (!service || r.service === service) &&
      (exactId
        ? String(r.id) === exactId
        : !query ||
          [
            r.name,
            r.domain,
            r.segment,
            r.idea,
            r.fact,
            r.question,
            r.service,
            r.quote,
            r.team,
            r.topic,
            r.example?.title,
            r.example?.reason,
            r.related?.domain,
            r.trigger,
            r.reason,
            r.sourceKind,
            r.validation?.industry,
            r.validation?.archive?.note,
            r.validation?.archive && archiveLabels[r.validation.archive.focus],
            r.validation?.repeat?.words,
            r.validation?.repeat?.peers.join(" "),
            r.validation?.family?.label,
            r.validation?.family?.members.map((x) => x.domain).join(" "),
            r.validation?.family?.note,
            r.validation?.gap?.note,
            r.validation?.listing?.observed?.parents?.join(" "),
            r.validation?.listing?.observed?.hq?.join(" "),
            r.validation?.listing?.observed?.industry?.join(" "),
            r.validation?.listing?.observed?.alternatives?.join(" "),
            r.validation?.listing?.observed?.blurb,
            r.validation?.flag?.note,
            r.validation?.staffing?.scope,
            r.validation?.staffing?.note,
            r.validation?.staffing?.range,
            r.validation?.staffEvidence?.scope,
            r.validation?.staffEvidence?.range,
            r.validation?.secondary?.note,
            r.validation?.secondary?.peer,
            r.validation?.secondary?.lane,
            r.validation?.campus && "University of Michigan U-M",
            r.validation?.campus && campusLabels[r.validation.campus.kind],
            r.validation?.campus?.note,
            r.validation?.campus?.ask,
            r.validation?.campus?.related
              ?.map((source) => source.title)
              .join(" "),
            r.validation?.refreshLead?.fact,
            r.validation?.refreshLead?.ask,
            r.validation?.refreshLead?.locate,
            r.validation?.board?.queue,
            r.validation?.board?.evidence?.role,
            r.validation?.board?.evidence?.test.team,
            r.validation?.board?.evidence?.test.question,
            r.validation?.board?.evidence?.test.idea,
            r.validation?.board?.evidence?.activity.kind,
            r.validation?.comparison?.note,
            r.validation?.comparison?.locate,
            r.validation?.comparison?.ask,
            r.validation?.discussion?.role,
            r.validation?.discussion?.angle,
            r.validation?.project?.note,
            r.validation?.project?.measure,
            r.validation?.project?.stop,
            r.validation?.listing?.observed?.name,
            r.validation?.listing?.observed?.location,
            r.validation?.listing?.observed?.status,
            r.validation?.listing?.observed?.batch,
            r.validation?.programs?.map((p) => p.label).join(" "),
            r.validation?.origin,
            r.validation?.similar?.join(" "),
            r.validation?.parent,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query)),
  );
  const shown = list.slice(page * 30, page * 30 + 30);
  const current = shown.find((r) => r.id === id) || shown[0];

  function reset() {
    go(0);
    pick(undefined);
  }
  function select(value: Queue | number) {
    reset();
    filter("");
    setService("");
    setGroup(value);
    search("");
  }
  function startReview(row: Row | ReviewTarget) {
    if (typeof row === "string") reviewBoard.current?.show(row);
    else reviewBoard.current?.show(row.id, list);
    setView("Review");
    switcher.current?.scrollIntoView({ block: "start" });
    switcher.current?.querySelectorAll("button")[2]?.focus();
  }
  function openQueue(key: Queue) {
    select(key);
    const buttons = switcher.current;
    // Set this before the first paint. Closing the controls a frame later can
    // hide a field after a keyboard user has already focused it.
    setShowFilters(!buttons || buttons.offsetWidth >= 690);
    setView("Companies");
    buttons?.querySelector("button")?.focus();
    buttons?.scrollIntoView({ block: "start" });
  }

  return (
    <CampaignResults value={records}>
      <div className="directory">
        <div
          className="research-nav"
          role="group"
          aria-label="Research views"
          ref={switcher}
        >
          {views.map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                if (v === "Companies") setShowFilters(true);
                setView(v);
              }}
            >
              {v}
            </button>
          ))}
        </div>
        {view === "Goals" && (
          <Goals
            checks={checks}
            log={log}
            startReview={startReview}
            queues={queues}
            date={data.date}
            asOf={asOf}
            open={openQueue}
          />
        )}
        {!!audited.length && (
          <div hidden={view !== "Review"}>
            <Review
              ref={reviewBoard}
              sets={checks}
              log={log}
              setLog={setLog}
              asOf={asOf}
              snapshot={data.auditDate || data.date}
            />
          </div>
        )}
        <div hidden={view !== "Replies"}>
          <ResponseReport asOf={asOf} setRecords={setRecords} />
        </div>
        {view === "Companies" && (
          <>
            <div className="research-context">
              <p>
                Checked {data.date} · Research only. No company has clearance
                for contact.
              </p>
              {queues.recent.length > 0 && typeof group === "number" && (
                <button onClick={() => openQueue("recent")}>
                  Review {number(queues.recent.length)} recent announcements
                </button>
              )}
            </div>
            <details
              className="query-controls"
              open={showFilters}
              onToggle={(event) => setShowFilters(event.currentTarget.open)}
            >
              <summary>Search and filter</summary>
              <div className="tools">
                <label className="research-search">
                  Search companies
                  <input
                    type="search"
                    aria-label="Search research"
                    placeholder="Name, #ID, domain or project"
                    value={q}
                    onChange={(e) => {
                      const value = e.target.value;
                      // An exact ID from a saved brief can be outside the active queue.
                      if (/^#[1-9][0-9]*$/.test(value.trim())) select(0);
                      else reset();
                      search(value);
                    }}
                  />
                </label>
                <label>
                  Research group
                  <select
                    value={group}
                    onChange={(e) =>
                      select(
                        /^\d+$/.test(e.target.value)
                          ? Number(e.target.value)
                          : (e.target.value as Queue),
                      )
                    }
                  >
                    <optgroup label="Directory">
                      {labels.map((label, i) => (
                        <option key={i} value={i}>
                          {label} ({number(sets[i].length)})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Outreach goals">
                      {(Object.keys(queueNames) as Queue[]).map((key) => (
                        <option key={key} value={key}>
                          {queueNames[key]} ({number(queues[key].length)})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <label>
                  Evidence
                  <select
                    aria-label="Evidence status"
                    value={state}
                    onChange={(e) => {
                      reset();
                      filter(e.target.value);
                    }}
                  >
                    <option value="">All statuses</option>
                    {Array.from(new Set(selected.map((r) => r.state))).map(
                      (s) => (
                        <option key={s}>{s}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Service line
                  <select
                    value={service}
                    onChange={(e) => {
                      reset();
                      setService(e.target.value);
                    }}
                  >
                    <option value="">All services</option>
                    {Object.entries(services).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            <div className="research-count">
              <strong aria-live="polite">
                {number(list.length)}{" "}
                {list.length === 1 ? "company" : "companies"}
                {typeof group === "string" && " · " + queueNames[group]}
              </strong>
              {(group !== 0 || q || state || service) && (
                <button onClick={() => select(0)}>Clear filters</button>
              )}
            </div>
            {!current ? (
              <p>
                No matching companies. Try another name or clear the filters.
              </p>
            ) : (
              <div className="layout">
                <div
                  className="roster"
                  key={group + q + state + service + page}
                >
                  {shown.map((r) => (
                    <div key={r.id}>
                      <button
                        aria-pressed={current.id === r.id}
                        onClick={() => pick(r.id)}
                      >
                        <span>
                          <strong>{r.name}</strong>
                          <small>{r.domain}</small>
                          {r.validation?.next === "scope" && (
                            <small className="caution">
                              Check for duplication
                            </small>
                          )}
                          {log.has(r.id) && (
                            <small className="flag">
                              {decisions[log.get(r.id)!.decision]}
                            </small>
                          )}
                        </span>
                        <em>
                          {restricted(r) && r.state !== "Excluded"
                            ? "On hold"
                            : r.sourceKind || r.state}
                          {r.state === "Opportunity" && r.date && (
                            <small>{r.date}</small>
                          )}
                        </em>
                      </button>
                      {current.id === r.id && (
                        <div className="narrow">
                          <Details
                            r={r}
                            asOf={asOf}
                            startReview={startReview}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="wide" key={current.id}>
                  <Details r={current} asOf={asOf} startReview={startReview} />
                </div>
              </div>
            )}
            {list.length > 30 && (
              <div className="pager">
                <button disabled={!page} onClick={() => go(page - 1)}>
                  Previous
                </button>
                Page {page + 1} of {Math.ceil(list.length / 30)}
                <button
                  disabled={page * 30 + 30 >= list.length}
                  onClick={() => go(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
            <details className="research-method">
              <summary>How to read this data</summary>
              <p>
                {number(stats.usable)} readable pages from {number(stats.pages)}{" "}
                URL checks. {number(stats.web_matches)} of{" "}
                {number(stats.legacy)} saved passages appeared again. Some pages
                were skipped. This is a text comparison only.
              </p>
              <p>
                The model made the research judgments. Archive checks explain
                existing restrictions from saved records only. Some text is
                incomplete, outdated or hard to read. Evidence history shows
                original checks. Links from earlier research may have changed.
                Automated questions come from keywords. Shortlist membership and
                tiers come from November. Confirm the source and company
                identity before relying on a finding.
              </p>
            </details>
          </>
        )}
        {data.retainThrough && (
          <small className="retention">
            Keep this research and review files private. Delete local copies
            after {data.retainThrough} UTC.
          </small>
        )}
      </div>
    </CampaignResults>
  );
}
