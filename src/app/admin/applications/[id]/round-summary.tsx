import type { RoundAggregate } from "@/lib/evaluation.js";
import type { ReactNode } from "react";

type Props = {
  name: string;
  aggregate: RoundAggregate;
  locked: number;
  records: number;
  hasRubric: boolean;
  children: ReactNode;
};

// Present the canonical aggregate. An evaluation record can be a partial,
// superseded or voided form, so its presence alone cannot count as evidence.
export default function RoundSummary({ name, aggregate, locked, records, hasRubric, children }: Props) {
  return (
    <section className="file-round">
      <div className="file-round-heading">
        <h3>{name}</h3>
        {hasRubric && aggregate.score !== null
          ? <strong>{aggregate.score.toFixed(1)}<span> / 100</span></strong>
          : <span>{hasRubric ? "Pending" : "Rubric unavailable"}</span>}
      </div>
      {hasRubric && (
        <p className="file-review-count">
          {aggregate.count} qualifying {aggregate.count === 1 ? "review" : "reviews"}
          {aggregate.count > 0 && <> · {locked} locked</>}
        </p>
      )}
      {hasRubric && aggregate.spread !== null && <p className="file-spread" data-review={aggregate.status === "REVIEW" || undefined}>
        {aggregate.status === "REVIEW" && "Review the ratings · "}Score gap of {aggregate.spread.toFixed(1)} points
      </p>}
      {records > 0 && (
        <details className="file-evaluations">
          <summary>Ratings and notes ({records})</summary>
          {children}
        </details>
      )}
    </section>
  );
}
