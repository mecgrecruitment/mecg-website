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

  return (
    <section aria-labelledby="rush-evaluation-queue">
      <h2 id="rush-evaluation-queue">Evaluation follow-up</h2>
      <p className="text-sm leading-6 text-muted">
        {totals.assigned > 0 ? `${totals.submitted} of ${totals.assigned} assigned evaluations submitted.` : "No evaluations assigned yet."}
      </p>
      {canOperate && active.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {active.slice(0, 3).map((round) => {
            const screening = round.kind === "APPLICATION_SCREEN";
            const href = screening ? "/admin/screening" : `/admin/rounds/${encodeURIComponent(round.id)}`;
            const detail = screening ? "Review screening assignments" : round.open > 0
              ? `${round.open} ${round.open === 1 ? "evaluation" : "evaluations"} open`
              : round.total > 0 ? "No open evaluations" : "No evaluations assigned";
            return (
              <li key={round.id}>
                <Link href={withWorkspaceCycle(href, cycleId)} className="group block min-h-11 py-3">
                  <span className="block break-words text-sm font-semibold text-mecg-navy group-hover:underline">{round.name}</span>
                  <span className="mt-1 block text-sm text-muted">{round.status === "PUBLISHED" && `${roundStatusLabel(round.status)} · `}{detail}</span>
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
