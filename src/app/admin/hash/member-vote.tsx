import StatusPill from "@/components/status-pill";
import { hashYesPercent, revealedHashOutcome, type HashRoomTally } from "@/lib/hash-tally";

export type HashTallyRow = HashRoomTally;

// The counts and the rule that reads them belong together, and every layout
// (decision queue, stage panel) shows the same cell, so the rule is written
// once here. A stage vote passes people forward rather than offering, so the
// pill labels are a prop.
export function MemberVote({ tally, labels = { pass: "Offer", fail: "No offer" } }: { tally: HashTallyRow | undefined; labels?: { pass: string; fail: string } }) {
  if (!tally) return <span className="text-xs text-muted">—</span>;
  const outcome = revealedHashOutcome(tally);
  if (tally.outcome === "WAITING") return <p className="text-xs text-muted">Waiting for the facilitator to open voting</p>;
  if (tally.outcome === "SEALED") {
    return <p className="text-xs text-muted">Ballot sealed · <span className="tabular">{tally.total_votes}</span> {tally.total_votes === 1 ? "vote" : "votes"} · Awaiting reveal in the Hash room</p>;
  }
  if (outcome === "PENDING") {
    return (
      <p className="text-xs text-muted">
        <span className="tabular">{tally.total_votes}/{tally.quorum}</span> votes for quorum · {tally.total_votes >= tally.quorum ? "Ready to seal in the Hash room" : "Blind voting open"}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-xs text-muted"><strong className="tabular text-mecg-navy">{hashYesPercent(tally.yes_count, tally.total_votes)}% Yes</strong> · 60% required</p>
      <VoteBar tally={tally} />
      <p className="text-xs text-muted">
        <span className="tabular">{tally.yes_count}</span> Yes · <span className="tabular">{tally.unsure_count}</span> Unsure · <span className="tabular">{tally.no_count}</span> No
      </p>
      <span className="vote-outcome" data-outcome={outcome}><StatusPill tone={outcome === "OFFER" ? "navy" : "neutral"}>{outcome === "OFFER" ? labels.pass : labels.fail}</StatusPill></span>
    </div>
  );
}

// All three shares use the same denominator. Unsure counts toward turnout,
// but only the Yes segment is compared with the 60% threshold.
function VoteBar({ tally }: { tally: HashTallyRow }) {
  const share = (count: number) => `${(count / tally.total_votes) * 100}%`;
  return (
    <span className="vote-bar max-w-full" aria-hidden="true">
      <span data-vote="YES" style={{ width: share(tally.yes_count) }} />
      <span data-vote="UNSURE" style={{ width: share(tally.unsure_count) }} />
      <span data-vote="NO" style={{ width: share(tally.no_count) }} />
      <i className="ring-1 ring-white" style={{ left: "60%" }} />
    </span>
  );
}

// Notes arrive without an author and in an order that cannot be lined up
// against vote timestamps, so they are rendered exactly as they arrive.
export function MemberNotes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-mecg-navy">What members wrote</h3>
      <p className="mt-0.5 text-xs text-muted">Notes are shown without names.</p>
      <ul className="mt-2 flex flex-col gap-2">
        {notes.slice(0, 10).map((note, index) => (
          <li key={`${index}-${note}`} className="text-xs leading-5 text-muted">{note}</li>
        ))}
      </ul>
      {notes.length > 10 && <p className="mt-2 text-xs text-muted">and {notes.length - 10} more</p>}
    </div>
  );
}
