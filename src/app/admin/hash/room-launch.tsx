import Link from "@/components/workspace-link";
import { revealedHashOutcome, type HashRoomTally, type HashStage } from "@/lib/hash-tally";
import { hashStageLabel } from "@/lib/labels";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";

export default function HashRoomLaunch({ cycleId, stage, ballots }: {
  cycleId: string;
  stage: HashStage | "FINAL";
  ballots: HashRoomTally[];
}) {
  let waiting = 0;
  let voting = 0;
  let sealed = 0;
  let revealed = 0;
  for (const ballot of ballots) {
    if (ballot.outcome === "WAITING") waiting += 1;
    else if (ballot.outcome === "SEALED") sealed += 1;
    else if (revealedHashOutcome(ballot) !== "PENDING") revealed += 1;
    else if (ballot.outcome === "BLIND") voting += 1;
  }

  return (
    <section aria-labelledby="hash-room-launch" className="overflow-hidden rounded-xl bg-mecg-navy text-white">
      <div className="flex flex-wrap items-center justify-between gap-5 p-5 sm:px-7 sm:py-6">
        <div>
          <h2 id="hash-room-launch" className="text-2xl font-semibold tracking-heading">{hashStageLabel(stage)} Hash room</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-white/70">Review each applicant before opening their ballot. Seal it to stop voting, then reveal the result when the room is ready.</p>
        </div>
        <Link href={withWorkspaceCycle("/admin/hash/deliberate", cycleId)} className="button-light text-sm">Open Hash room <span aria-hidden="true">→</span></Link>
      </div>
      <dl className="grid grid-cols-2 border-t border-white/15 sm:grid-cols-4 sm:divide-x sm:divide-white/15">
        {[["Waiting to open", waiting], ["Voting open", voting], ["Sealed", sealed], ["Revealed", revealed]].map(([label, count]) => (
          <div key={label} className="flex flex-col gap-1 px-3 py-3 sm:px-7">
            <dt className="text-sm text-white/70">{label}</dt>
            <dd className="tabular order-first text-xl font-semibold">{count}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
