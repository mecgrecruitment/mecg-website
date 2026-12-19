import Link from "@/components/workspace-link";
import { blockerHref, type TransitionBlocker } from "@/lib/transitions";

// The checks that refused (or would refuse) a state change, each linking to where it
// is fixed. Warnings are listed too; they never stop the move.
export default function BlockerList({ blockers, cycleId, heading }: { blockers: readonly TransitionBlocker[]; cycleId: string; heading: string }) {
  if (!blockers.length) return null;
  return (
    <div className="mt-3 rounded-xl bg-white p-4 inset-ring inset-ring-line">
      <h3 className="text-sm font-semibold">{heading}</h3>
      <ul className="mt-2 space-y-2 text-sm">
        {blockers.map((blocker) => {
          const href = blockerHref(blocker, cycleId);
          return <li key={blocker.code} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>{blocker.severity === "warning" && <span className="font-semibold">Note: </span>}{blocker.message}</span>
            {href && <Link href={href} className="min-h-6 font-semibold text-mecg-blue underline underline-offset-4">Fix this</Link>}
          </li>;
        })}
      </ul>
    </div>
  );
}
