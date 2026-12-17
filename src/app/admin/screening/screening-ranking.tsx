// design-owner: client:MECG because this is the club's recruitment workspace under docs/DESIGN.md
import { CLASS_YEAR_LABELS, type ClassYear } from "@/lib/workflow";
import { rankScreeningResults } from "./screening-result-groups";
import { recommendationLabel, recommendationSummary } from "./screening-stage";

type RankedApplicant = ReturnType<typeof rankScreeningResults>[number];

const ROW = "grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 sm:grid-cols-[3rem_minmax(0,1fr)_5rem_minmax(10rem,14rem)_1rem]";
// The list clips to its rounded corners, so the focus ring is drawn inward. `!` is
// needed because workspace.css sets an outward summary offset outside any layer.
const SUMMARY_FOCUS = "focus-visible:-outline-offset-2!";

// Compact internal ranking. Each row is a native disclosure, so every score,
// rubric rating and note is one keyboard press away without a client bundle.
// Only data the overview RPC already returned to this viewer is rendered.
export default function ScreeningRanking({ applicants }: { applicants: RankedApplicant[] }) {
  if (applicants.length === 0) {
    return <p className="rounded-xl px-4 py-3 text-sm text-muted inset-ring inset-ring-line">The review closed with no submitted reviews, so there is nothing to rank.</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl bg-white inset-ring inset-ring-line">
      <div aria-hidden="true" className={`${ROW} border-b border-line px-4 py-3 text-xs font-semibold text-muted`}>
        <span>Rank</span>
        <span>Applicant</span>
        <span className="text-right sm:text-left">Average</span>
        <span className="hidden sm:block">Recommendations</span>
        <span />
      </div>
      <ol className="divide-y divide-line" aria-label="Internal ranking">
        {applicants.map((applicant) => {
          const recs = recommendationSummary(applicant.recommendationCounts);
          const profile = [
            applicant.classYear ? CLASS_YEAR_LABELS[applicant.classYear as ClassYear] ?? applicant.classYear : null,
            applicant.major,
          ].filter(Boolean).join(" \u00b7 ");
          return (
            <li key={applicant.code}>
              <details className="group">
                <summary className={`${ROW} cursor-pointer list-none px-4 py-3 hover:bg-mecg-blue/5 [&::-webkit-details-marker]:hidden ${SUMMARY_FOCUS}`}>
                  <span className="text-sm font-semibold tabular-nums text-mecg-navy"><span className="sr-only">Rank </span>{applicant.rank}</span>
                  <span className="min-w-0">
                    {applicant.applicantName
                      ? <><span className="block truncate text-sm font-semibold text-mecg-navy">{applicant.applicantName}</span><span className="block font-mono text-xs text-muted">{applicant.code}</span></>
                      : <span className="block font-mono text-sm text-mecg-navy">{applicant.code}</span>}
                  </span>
                  <span className="text-right text-sm font-semibold tabular-nums text-mecg-navy sm:text-left"><span className="sr-only">Average </span>{applicant.averageScore.toFixed(1)}</span>
                  <span className="col-start-2 col-end-3 text-sm text-muted sm:col-auto"><span className="sr-only">Recommendations: </span>{recs || "None"}</span>
                  {/* On phones the chevron sits under the average, so a row still reads as openable. */}
                  <svg viewBox="0 0 24 24" className="col-start-3 h-4 w-4 self-center justify-self-end text-muted transition-transform group-open:rotate-180 sm:col-auto sm:justify-self-auto" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </summary>
                <div className="space-y-4 border-t border-line bg-wash px-4 py-4 sm:pl-[4.75rem]">
                  <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    {profile && <div><dt className="sr-only">Class and major</dt><dd className="text-muted">{profile}</dd></div>}
                    <div className="flex gap-1"><dt className="text-muted">Z-score</dt><dd className="tabular-nums text-mecg-navy">{applicant.zScore === null ? "\u2013" : applicant.zScore.toFixed(2)}</dd></div>
                    <div className="flex gap-1"><dt className="text-muted">Events</dt><dd className="text-mecg-navy">{applicant.events.length ? applicant.events.join(", ") : "None checked in"}</dd></div>
                  </dl>
                  <ul className="space-y-3">
                    {applicant.reviews.map((review, index) => (
                      <li key={review.reviewerId ?? index} className="rounded-xl bg-white px-4 py-3 inset-ring inset-ring-line">
                        <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                          <span className="font-semibold text-mecg-navy">{review.reviewerName ?? `Reviewer ${index + 1}`}</span>
                          <span className="tabular-nums text-mecg-navy">Score {review.score.toFixed(1)}</span>
                          <span className="text-muted">{recommendationLabel(review.recommendation)}</span>
                        </p>
                        {review.ratings.length > 0 && (
                          <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_2.5rem] gap-x-4 gap-y-1 text-sm sm:grid-cols-[minmax(0,14rem)_3rem_minmax(0,1fr)]">
                            {review.ratings.map((rating) => (
                              <div key={rating.key} className="contents">
                                <dt className="text-muted">{rating.name}</dt>
                                <dd className="tabular-nums text-mecg-navy">{rating.score}</dd>
                                <dd className={`col-span-2 text-muted sm:col-span-1 ${rating.note ? "" : "hidden sm:block"}`}>{rating.note ?? ""}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                        {review.evidence && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{review.evidence}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
