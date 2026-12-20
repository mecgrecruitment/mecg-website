import Link from "@/components/workspace-link";
import { roundStatusLabel } from "@/lib/labels";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { RoundProgress } from "./recruitment-dashboard-data";

export default function RushEvaluationQueue({ rounds, cycleId, canOperate }: {
  rounds: RoundProgress[];
  cycleId: string;
  canOperate: boolean;
}) {
  const active = rounds.filter((round) => round.status === "PUBLISHED" || round.status === "ACTIVE")
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const activeOpen = active.reduce((total, round) => total + round.open, 0);
  const assigned = rounds.reduce((total, round) => total + round.total, 0);
  const submitted = rounds.reduce((total, round) => total + round.submitted, 0);

  function roundRow(round: RoundProgress) {
    const screening = round.kind === "APPLICATION_SCREEN";
    const href = screening ? "/admin/screening" : "/admin/rounds/" + encodeURIComponent(round.id) + (round.open ? "#round-assignments" : "");
    const content = <>
      <span className="recruitment-evaluation-heading">
        <strong>{round.name}</strong>
        {canOperate && <span aria-hidden="true">→</span>}
      </span>
      <span className="recruitment-quiet">
        {round.status === "PUBLISHED" && roundStatusLabel(round.status) + " · "}
        {screening ? "Review screening assignments" : round.total ? <>
          {round.submitted} of {round.total} submitted · {round.open} {round.open === 1 ? "evaluation" : "evaluations"} open
        </> : "No assignments yet"}
      </span>
      {!screening && round.total > 0 && <progress aria-label={round.name + " forms submitted"} max={round.total} value={round.submitted} />}
    </>;
    return <li key={round.id}>
      {canOperate ? <Link href={withWorkspaceCycle(href, cycleId)}>{content}</Link> : <div>{content}</div>}
    </li>;
  }

  return <section aria-labelledby="rush-evaluation-queue">
    <div className="recruitment-evaluation-heading">
      <h3 id="rush-evaluation-queue">Evaluations</h3>
      {activeOpen > 0 && <span className="recruitment-evaluation-open">{activeOpen} open</span>}
    </div>
    {active.length ? <ul className="recruitment-evaluations">{active.map(roundRow)}</ul>
      : <p className="recruitment-quiet">No open rounds.</p>}
    {assigned > 0 && <details className="recruitment-disclosure">
      <summary>All rounds · {submitted} of {assigned}</summary>
      <p className="recruitment-quiet">{submitted} of {assigned} assigned evaluations submitted. Forms can include partial observations. Check each round for qualifying reviews.</p>
    </details>}
    {canOperate && <Link href={withWorkspaceCycle("/admin/rounds", cycleId)} className="applicant-text-action">All interview rounds <span aria-hidden="true">→</span></Link>}
  </section>;
}
