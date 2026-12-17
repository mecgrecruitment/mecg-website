import Link from "@/components/workspace-link";
import { roundStatusLabel } from "@/lib/labels";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { RoundProgress } from "./recruitment-dashboard-data";

export default function RushEvaluationQueue({ rounds, cycleId, canOperate }: {
  rounds: RoundProgress[];
  cycleId: string;
  canOperate: boolean;
}) {
  const totals = rounds.reduce((sum, round) => ({
    assigned: sum.assigned + round.total,
    submitted: sum.submitted + round.submitted,
  }), { assigned: 0, submitted: 0 });
  const active = rounds.filter((round) => round.status === "PUBLISHED" || round.status === "ACTIVE");
  active.sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const activeOpen = active.reduce((total, round) => total + round.open, 0);

  return (
    <section aria-labelledby="rush-evaluation-queue">
      <div className="recruitment-evaluation-heading">
        <h2 id="rush-evaluation-queue">Evaluation follow-up</h2>
        {activeOpen > 0 && <span className="recruitment-evaluation-open">{activeOpen} open</span>}
      </div>
      <p className="text-sm leading-6 text-muted">
        {totals.assigned > 0 ? `${totals.submitted} of ${totals.assigned} assigned evaluations submitted.` : "No evaluations assigned yet."}
      </p>
      {canOperate && active.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {active.slice(0, 3).map((round) => {
            const screening = round.kind === "APPLICATION_SCREEN";
            const roundHref = `/admin/rounds/${encodeURIComponent(round.id)}`;
            const href = screening ? "/admin/screening" : round.open > 0 ? `${roundHref}#round-assignments` : roundHref;
            const detail = screening ? "Review screening assignments" : round.open > 0
              ? `${round.open} ${round.open === 1 ? "evaluation" : "evaluations"} open`
              : round.total > 0 ? "No open evaluations" : "No evaluations assigned";
            return (
              <li key={round.id}>
                <Link href={withWorkspaceCycle(href, cycleId)} className="group flex min-h-11 items-center justify-between gap-2 py-2">
                  <span>
                    <span className="block break-words text-sm font-semibold text-mecg-navy group-hover:underline">{round.name}</span>
                    <span className="mt-1 block text-xs text-muted">{round.status === "PUBLISHED" && `${roundStatusLabel(round.status)} · `}{detail}</span>
                  </span>
                  <span aria-hidden="true" className="text-mecg-blue">→</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {canOperate && (
        <Link href={withWorkspaceCycle("/admin/rounds", cycleId)} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-mecg-blue hover:underline">All interview rounds</Link>
      )}
    </section>
  );
}
