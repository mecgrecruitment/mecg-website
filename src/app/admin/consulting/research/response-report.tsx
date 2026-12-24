import { useState, useRef, createContext, useContext } from "react";
import { formatCount as count, services, type Row } from "./quality";
import {
  csvHeader,
  comparable,
  projectHistory,
  type Comparison,
  deliveryOptions,
  flags,
  maxBytes,
  readOutcomes,
  replyOptions,
  segmentLabels,
  segments,
  summarize,
  targets,
  type Outcome,
  type Segment,
  type rate,
} from "./outcomes";

const percent = (n: number) => (100 * n).toFixed(1) + "%";
function Result({ value }: { value: ReturnType<typeof rate> }) {
  if (!value) return <span className="unmeasured">Not measured</span>;
  return (
    <span>
      <strong>{percent(value.fraction)}</strong> · {count(value.count)} of{" "}
      {count(value.total)}
      <small>
        95% interval {percent(value.low)}–{percent(value.high)}
      </small>
    </span>
  );
}

function quantity(n: number, singular: string, plural = singular + "s") {
  return count(n) + " " + (n === 1 ? singular : plural);
}

export const CampaignResults = createContext<Outcome[]>([]);

export function ProjectHistory({ row }: { row: Row }) {
  const records = useContext(CampaignResults);
  const [route, setRoute] = useState("");
  if (!records.length || !row.service) return null;
  const similar = projectHistory(records, row.service, row.sourceKind, route);
  if (!similar) return null;
  return (
    <details className="cohort">
      <summary>Replies for similar outreach</summary>
      <p>
        {services[row.service]} ·{" "}
        {row.sourceKind === "Announcement"
          ? "Company announcement"
          : "Publication"}
      </p>
      <label>
        Contact route
        <select value={route} onChange={(e) => setRoute(e.target.value)}>
          <option value="">All routes</option>
          {Object.entries(segments.route).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {similar.attempts ? (
        <>
          <p>
            {quantity(similar.complete, "complete window")} from{" "}
            {quantity(similar.attempts, "first attempt")}.
          </p>
          <dl>
            <dt>Human replies</dt>
            <dd>
              <Result value={similar.human} />
            </dd>
            <dt>Positive replies</dt>
            <dd>
              <Result value={similar.positive} />
            </dd>
            <dt>Meetings booked</dt>
            <dd>
              <Result value={similar.booked} />
            </dd>
          </dl>
          {!!(similar.waiting + similar.missing + similar.unconfirmed) && (
            <p className="caution">
              {count(similar.waiting)} pending · {count(similar.missing)}{" "}
              missing follow-up · {count(similar.unconfirmed)} unknown delivery
            </p>
          )}
          <small>
            These outcomes come from the imported campaign. The companies may
            differ in size, timing and relationship. This company’s individual
            response probability remains unknown.
          </small>
        </>
      ) : (
        <p>
          No matching attempts in the loaded campaign. Response rate unknown.
        </p>
      )}
    </details>
  );
}

function CsvGuide() {
  return (
    <details className="csv-guide">
      <summary>How to prepare the CSV</summary>
      <p>
        Use one campaign. Include every first attempt, even failures. Merge
        follow-ups and subsidiaries before importing. Keep names, addresses and
        messages out of this file.
      </p>
      <dl>
        <dt>parent_id</dt>
        <dd>
          Use a new anonymous code for each parent, P followed by 7–15 uppercase
          letters or digits. Keep the code list separate.
        </dd>
        <dt>attempted_on, delivered_on, observed_through</dt>
        <dd>
          Use YYYY-MM-DD in UTC. Enter the first attempt, confirmed delivery and
          last day checked for all outcomes. Count the delivery day and the next
          20 days only.
        </dd>
        <dt>delivery</dt>
        <dd>
          {deliveryOptions.join(", ")}. Without confirmed delivery leave
          delivered_on blank and set all three outcomes to unknown. A send
          receipt alone leaves delivery unknown.
        </dd>
        <dt>reply_21d</dt>
        <dd>
          {replyOptions.join(", ")}. Record the first substantive human reply. A
          positive means explicit interest in a project discussion. Count a
          human refusal as declined. Use automatic for automated replies alone
          and none only after a complete check.
        </dd>
        <dt>meeting_21d, opt_out_21d</dt>
        <dd>
          {flags.join(", ")}. Count a new booking in the window even if the
          meeting is later. Record any opt-out independently of reply type.
          Apply opt-outs in the source system immediately.
        </dd>
        <dt>How to label the opening</dt>
        <dd>
          Use milestone if the first line leads with dated company news. Use
          workflow if it asks about a specific process first. Mark case_used yes
          only for a case mentioned in the message. A packet alone does not
          count.
        </dd>
        {(Object.keys(segments) as Segment[]).map((key) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{Object.keys(segments[key]).join(", ")}</dd>
          </div>
        ))}
      </dl>
      <p>
        Use indirect, non-identifying data only. The file is read in memory. It
        cannot update another system or stop a sequence.
      </p>
    </details>
  );
}

export function ResponseReport({
  asOf,
  setRecords,
}: {
  asOf: string;
  setRecords: (r: Outcome[]) => void;
}) {
  const records = useContext(CampaignResults);
  const [filters, setFilters] = useState<Comparison>({});
  const subset = comparable(records, filters);
  const comparison = summarize(subset);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [dimension, setDimension] = useState<Segment>("route");
  const input = useRef<HTMLInputElement>(null);
  const all = summarize(records);
  const loaded = all.attempts > 0;
  async function load(file: File) {
    setError("");
    setFilters({});
    setPending(true);
    setRecords([]);
    try {
      if (file.size > maxBytes) throw Error("Choose a CSV smaller than 2 MB.");
      const text = await file.text();
      setRecords(readOutcomes(text, asOf));
    } catch (err) {
      setError(
        err instanceof Error && !(err instanceof DOMException)
          ? err.message
          : "Could not open the file. Choose a readable CSV.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="research-report">
      <section>
        <h2>
          {loaded
            ? "Results for this campaign"
            : "How often do companies respond?"}
        </h2>
        <p>
          {loaded
            ? "Campaign results evaluated on " +
              asOf +
              " UTC, based on the dates in the file. Each parent counts once."
            : "No campaign results are loaded. The percentages below are proposed goals. An individual company’s chance of replying is unknown."}
        </p>
        <table className="research-rates">
          <caption>21-day responses and first-attempt delivery</caption>
          <thead>
            <tr>
              <th scope="col">Outcome</th>
              <th scope="col">Observed</th>
              <th scope="col">Goal</th>
            </tr>
          </thead>
          <tbody>
            {targets.map(({ key, name, goal }) => (
              <tr key={key}>
                <th scope="row">{name}</th>
                <td>
                  <Result value={all[key]} />
                </td>
                <td>
                  {key === "bounce" ? "Under " : "At least "}
                  {goal}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Replies and bookings use confirmed deliveries with complete 21-day
          follow-up. Hard bounces use first attempts with a known delivery
          result.
        </p>
        <small>
          Automatic responses do not count. A referral counts as a human reply.
          Only explicit interest counts as positive. Results for small groups
          may change sharply with one more reply.
        </small>
      </section>
      {loaded && (
        <>
          <section>
            <h2>What the results cover</h2>
            <p>
              {quantity(all.attempts, "first attempt")} ·{" "}
              {quantity(
                all.delivered,
                "confirmed delivery",
                "confirmed deliveries",
              )}{" "}
              · {quantity(all.complete, "complete window")}
            </p>
            <p>
              {count(all.unconfirmed)} delivery results unknown ·{" "}
              {count(all.waiting)} still within 21 days · {count(all.missing)}{" "}
              missing follow-up
            </p>
            <p>
              {quantity(all.referrals, "referral")} in complete windows ·{" "}
              {quantity(all.optOuts, "reported opt-out")} across all deliveries
            </p>
            {(all.missing > 0 || all.unconfirmed > 0) && (
              <p className="caution">
                Resolve gaps before comparing results. Missing records can
                change the rates.
              </p>
            )}
            {all.sensitivity && (
              <p>
                If none of the missing follow-ups were positive, the positive
                rate across mature deliveries would be{" "}
                {percent(all.sensitivity.low)}. If all were positive, it would
                be {percent(all.sensitivity.high)}. The difference shows how
                much incomplete follow-up could change the result.
              </p>
            )}
            {all.bounce && all.bounce.fraction >= 0.02 && (
              <p className="caution">
                Hard bounces reached the proposed limit. Check address
                verification before considering another wave.
              </p>
            )}
            {all.optOuts > 0 && (
              <p className="caution">
                Confirm that all opt-outs have been suppressed in the sending
                system.
              </p>
            )}
          </section>
          <section>
            <h2>Compare reply rates</h2>
            <p>
              To compare opening lines, choose similar projects and a single
              contact route first. Each brief also shows outcomes for its
              service and evidence type.
            </p>
            <div className="tools compare-filters">
              {(["service", "evidence", "route"] as const).map((key) => (
                <label key={key}>
                  {segmentLabels[key]}
                  <select
                    value={filters[key] || ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFilters({ ...filters, [key]: value });
                      if (value && key === dimension) setDimension("opening");
                    }}
                  >
                    <option value="">All</option>
                    {Object.entries(segments[key]).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="research-by">
              <p role="status">
                {quantity(comparison.complete, "complete window")} from{" "}
                {quantity(comparison.attempts, "selected attempt")}
              </p>
              {Object.values(filters).some(Boolean) && (
                <button onClick={() => setFilters({})}>Reset comparison</button>
              )}
            </div>
            {!!(
              comparison.waiting +
              comparison.missing +
              comparison.unconfirmed
            ) && (
              <p className="caution">
                {count(comparison.waiting)} still pending ·{" "}
                {count(comparison.missing)} missing follow-up ·{" "}
                {count(comparison.unconfirmed)} delivery unknown. Check coverage
                before comparing the rates.
              </p>
            )}
            {comparison.attempts ? (
              <>
                <label className="research-by">
                  Group by{" "}
                  <select
                    value={dimension}
                    onChange={(e) => setDimension(e.target.value as Segment)}
                  >
                    {(Object.keys(segments) as Segment[]).map((key) => (
                      <option
                        key={key}
                        value={key}
                        disabled={!!filters[key as keyof Comparison]}
                      >
                        {segmentLabels[key]}
                      </option>
                    ))}
                  </select>
                </label>
                <table className="research-rates breakdown">
                  <thead>
                    <tr>
                      <th scope="col">{segmentLabels[dimension]}</th>
                      <th scope="col">Human replies</th>
                      <th scope="col">Positive replies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(segments[dimension]).map(([key, label]) => {
                      const group = summarize(
                        subset.filter((row) => row[dimension] === key),
                      );
                      return group.attempts ? (
                        <tr key={key}>
                          <th scope="row">
                            {label}
                            <small>
                              {count(group.complete)} complete of{" "}
                              {count(group.attempts)} attempts
                            </small>
                          </th>
                          <td>
                            <span>Human replies</span>
                            <Result value={group.human} />
                          </td>
                          <td>
                            <span>Positive replies</span>
                            <Result value={group.positive} />
                          </td>
                        </tr>
                      ) : null;
                    })}
                  </tbody>
                </table>
              </>
            ) : (
              <p>No records match the selected filters. Try a broader group.</p>
            )}
            <small>
              Wilson intervals show statistical uncertainty. Selection and
              missing responses can still bias the comparison. A difference
              between groups cannot establish which approach caused it.
            </small>
          </section>
        </>
      )}
      <section>
        <h2>Measure a campaign</h2>
        <p>
          Use an anonymous CSV with one row per parent company. This page keeps
          the results in memory until cleared or reloaded.
        </p>
        <div className="research-actions">
          <a
            download="MECG-outcomes-template.csv"
            href={
              "data:text/csv;charset=utf-8," +
              encodeURIComponent(csvHeader + "\r\n")
            }
          >
            Download template
          </a>
          <input
            type="file"
            hidden
            ref={input}
            accept=".csv,text/csv"
            aria-label="Anonymous outcomes CSV"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void load(file);
            }}
          />
          <button
            disabled={pending}
            className="research-primary"
            onClick={() => input.current?.click()}
          >
            {pending
              ? "Checking file…"
              : loaded
                ? "Replace results"
                : "Open results CSV"}
          </button>
          {loaded && (
            <button
              onClick={() => {
                setRecords([]);
                setError("");
              }}
            >
              Clear results
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="caution">
            {error} No results loaded.
          </p>
        )}
        <div role="status">
          {loaded && (
            <p>
              {count(records.length)} companies loaded. Results appear above.
            </p>
          )}
        </div>
        <CsvGuide />
        <details className="csv-guide">
          <summary>How to test a more personal opening</summary>
          <p>
            For a future approved campaign, select companies where both
            approaches make sense. Within each service and contact route,
            randomly assign each parent to a news opening or a workflow
            question. Keep the sender, offer, schedule and follow-ups the same.
          </p>
          <p>
            Decide the campaign size before starting. Compare positive human
            replies after 21 days, then check meetings, hard bounces and
            opt-outs. Inspect delivery gaps and small groups before drawing
            conclusions. This report does not approve, assign or send messages.
          </p>
        </details>
      </section>
    </div>
  );
}
