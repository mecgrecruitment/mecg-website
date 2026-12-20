import type { RecruitmentAnalytics } from "./recruitment-analytics";
import "./cycle-report.css";

function Suppressed({ count, minimum }: { count: number; minimum: number }) {
  return <p className="cycle-report-note">
    {count} {count === 1 ? "reviewer qualified" : "reviewers qualified"}. Results are hidden for groups smaller than {minimum}.
  </p>;
}

// Counts share a zero baseline. These milestones can overlap, so they must
// never be stacked or used to imply a conversion from one row to the next.
function CountRows({ items, unit }: { items: Array<{ label: string; count: number }>; unit: "applications" | "reviewers" }) {
  const max = unit === "reviewers"
    ? Math.max(1, items.reduce((total, bucket) => total + bucket.count, 0))
    : items.reduce((largest, item) => Math.max(largest, item.count), 1);
  return (
    <div className="cycle-counts">
      <div className="cycle-count-heading" aria-hidden="true">
        <span>{unit === "applications" ? "Milestone" : "Assignments each"}</span>
        <span>{unit === "applications" ? "Applications" : "Reviewers"}</span>
      </div>
      <dl>
        {items.map(({ label, count }, index) => (
          <div key={index}>
            <dt>{label}{unit === "reviewers" && <span className="sr-only"> assignments each</span>}</dt>
            <dd>
              <meter min={0} max={max} value={count} aria-hidden="true" />
              <strong>{count}<span className="sr-only"> {count === 1 ? unit.slice(0, -1) : unit}</span></strong>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ReviewCompletion({ rounds }: Pick<RecruitmentAnalytics, "rounds">) {
  return (
    <section>
      <h3>Review completion</h3>
      {rounds.length === 0 ? <p className="cycle-report-note">No rounds recorded.</p> : (
        <ul className="cycle-completion">
          {rounds.map((round, index) => (
            <li key={index}>
              <div>
                <strong>{round.roundName}</strong>
                {round.assigned > 0 && round.completionRate !== null && <b>{round.completionRate.toFixed(1)}%</b>}
              </div>
              {round.assigned > 0 ? (
                <>
                  <p>{round.completed} of {round.assigned} assignments complete · {round.applicantCount} {round.applicantCount === 1 ? "applicant" : "applicants"}</p>
                  <progress max={round.assigned} value={round.completed} aria-hidden="true" />
                </>
              ) : <p>No assignments</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewerPatterns({ analytics }: { analytics: RecruitmentAnalytics }) {
  const { workload, evaluatorSignals: signals, minimumCohort } = analytics;
  const workloadMinimum = Math.max(minimumCohort, workload.minimumCohort ?? 0);
  const signalsMinimum = Math.max(minimumCohort, signals.minimumCohort ?? 0);
  return <>
    <section>
      <h3>Reviewer workload</h3>
      {workload.suppressed || workload.evaluatorCount < workloadMinimum ? (
        <Suppressed count={workload.evaluatorCount} minimum={workloadMinimum} />
      ) : (
        <>
          <p className="cycle-report-note">Median of <strong>{workload.medianAssignments?.toFixed(1)}</strong> assignments per reviewer across {workload.evaluatorCount} reviewers.</p>
          <CountRows unit="reviewers" items={(workload.buckets ?? []).map((bucket) => ({
            label: bucket.label, count: bucket.evaluatorCount,
          }))} />
        </>
      )}
    </section>
    <section>
      <h3>Scoring patterns</h3>
      {signals.suppressed || signals.evaluatorCount < signalsMinimum ? (
        <Suppressed count={signals.evaluatorCount} minimum={signalsMinimum} />
      ) : (
        <>
          <p className="cycle-report-note">Across {signals.evaluatorCount} reviewers with at least six scored reviews each.</p>
          <dl className="cycle-signal-list">
            <div><dt>Median score spread</dt><dd>{signals.medianConsistency?.toFixed(2)} points</dd></div>
            <div><dt>Median shift between halves</dt><dd>{signals.medianAbsoluteDrift?.toFixed(2)} points</dd></div>
            <div><dt>Spread of 0.80 points or more</dt><dd>{signals.highVarianceCount} of {signals.evaluatorCount}</dd></div>
            <div><dt>Shift of 0.50 points or more</dt><dd>{signals.highDriftCount} of {signals.evaluatorCount}</dd></div>
          </dl>
          <details className="cycle-report-method">
            <summary>How to read these figures</summary>
            <p>Spread is the sample standard deviation of a reviewer’s weighted scores. Shift is the absolute difference between their average scores in the first and second halves of their reviews, in time order. The mix of applicants can also affect these values.</p>
          </details>
        </>
      )}
    </section>
  </>;
}

function Criteria({ criteria, minimumCohort }: Pick<RecruitmentAnalytics, "criteria" | "minimumCohort">) {
  return (
    <section className="cycle-criteria" aria-labelledby="cycle-criteria-title">
      <h3 id="cycle-criteria-title">Rubric ratings</h3>
      {criteria.length === 0 ? <p className="cycle-report-note">No ratings recorded.</p> : (
        <>
          <p className="cycle-report-note" id="cycle-criteria-note">Ratings use a 1–5 scale. Spread is the sample standard deviation. Results with fewer than {minimumCohort} ratings stay private.</p>
          <table aria-labelledby="cycle-criteria-title" aria-describedby="cycle-criteria-note">
            <thead><tr>
              <th scope="col">Criterion and round</th>
              <th scope="col">Average</th><th scope="col">Spread</th><th scope="col">Ratings</th>
            </tr></thead>
            <tbody>
              {criteria.map((item, index) => (
                <tr key={index}>
                  <th scope="row">{item.criterionName}<span>{item.roundName}</span></th>
                  {item.suppressed || item.ratingCount < minimumCohort ? (
                    <td colSpan={3}>Too few ratings</td>
                  ) : (
                    <>
                      <td><span aria-hidden="true">Average</span>{item.average?.toFixed(2) ?? "Unavailable"}</td>
                      <td><span aria-hidden="true">Spread</span>{item.spread?.toFixed(2) ?? "Unavailable"}</td>
                      <td><span aria-hidden="true">Ratings</span>{item.ratingCount}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

export default function RecruitmentAnalyticsPanel({ analytics }: { analytics: RecruitmentAnalytics | null }) {
  if (!analytics?.available) {
    return (
      <section className="workspace-panel" id="cycle-report">
        <h2>Post-cycle analytics</h2>
        {analytics
          ? <p className="cycle-report-note">Application totals, reviewer workload and rubric ratings appear when the cycle closes.</p>
          : <p role="status" className="cycle-report-note">Couldn’t load analytics. Refresh to try again.</p>}
      </section>
    );
  }
  return (
    <section className="cycle-report" id="cycle-report" aria-labelledby="cycle-report-title">
      <header>
        <div className="cycle-report-heading">
          <h2 id="cycle-report-title">Post-cycle analytics</h2>
          <nav aria-label="Jump to cycle section">
            <a href="#cycle-criteria-title">Rubric ratings <span aria-hidden="true">↓</span></a>
            <a href="#cycle-checks-title">Cycle checks <span aria-hidden="true">↓</span></a>
          </nav>
        </div>
        <p className="cycle-report-note">Use these group results to plan the next cycle. They don’t affect applicant scores or rank reviewers.</p>
      </header>
      <div className="cycle-report-grid">
        <section>
          <h3>Applications</h3>
          {analytics.funnel.length ? <>
            <p className="cycle-report-note">Each application can appear at several milestones.</p>
            <CountRows items={analytics.funnel} unit="applications" />
          </> : <p className="cycle-report-note">No milestones recorded.</p>}
        </section>
        <ReviewCompletion rounds={analytics.rounds} />
        <ReviewerPatterns analytics={analytics} />
        <Criteria criteria={analytics.criteria} minimumCohort={analytics.minimumCohort} />
      </div>
    </section>
  );
}
