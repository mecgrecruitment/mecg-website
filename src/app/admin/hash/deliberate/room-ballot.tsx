import type { Ref } from "react";
import { BallotEnvelope } from "@/components/ballot-envelope";
import { hashYesPercent, type RoomTally, type VoteCounts } from "@/lib/hash-tally";
import { playRevealConfetti } from "./reveal-confetti";

export type BallotCue = "open" | "seal" | "reveal";

export function VoteDistribution({ counts }: { counts: VoteCounts }) {
  return (
    <>
      <p className="room-result-share">
        <strong>{counts.total ? `${hashYesPercent(counts.yes, counts.total)}%` : "—"}</strong>{" "}<span>Yes · 60% required</span>
      </p>
      <div aria-hidden="true" className="room-distribution">
        <span style={{ flex: counts.yes }} />
        <span style={{ flex: counts.unsure }} />
        <span style={{ flex: counts.no }} />
      </div>
      <dl className="room-counts grid grid-cols-3">
        {[
          ["Yes", counts.yes],
          ["Unsure", counts.unsure],
          ["No", counts.no],
        ].map(([label, total]) => (
          <div key={label}>
            <dt><span className="room-swatch" aria-hidden="true" />{label}</dt>
            <dd className="deck-name tabular-nums">{total}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function OutcomeStamp({ passed }: { passed: boolean }) {
  return (
    <svg className="room-outcome-stamp" aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="currentColor">
      <circle cx="32" cy="32" r="29" strokeWidth="2" fill={passed ? "currentColor" : "none"} />
      <circle cx="32" cy="32" r="25" stroke={passed ? "white" : "currentColor"} strokeWidth="1.5" strokeDasharray="1.5 2.43" />
      <path d={passed ? "M18 32l10 10 19-21" : "M19 32h26"} stroke={passed ? "white" : "currentColor"}
        strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The shared ballot renders only server-confirmed results. A private live read
// never enters this component, the queue or the presentation state.
export function RoomBallot({ row, cue, recorded, advanceTo, headingRef }: {
  row: RoomTally | undefined;
  cue?: BallotCue;
  recorded?: string | null;
  advanceTo: string | null;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  if (!row || (recorded && row.outcome !== "OFFER" && row.outcome !== "REJECT")) {
    return <p className="text-lg font-semibold">{recorded ? `Recorded · ${recorded}` : "No live ballot shown for this applicant."}</p>;
  }

  if (row.outcome === "OFFER" || row.outcome === "REJECT") {
    const passed = row.outcome === "OFFER";
    const final = advanceTo === null;
    return (
      <div className="room-reveal" data-outcome={row.outcome} data-final={final || undefined}>
        {cue === "reveal" && (
          <>
            <div className="room-reveal-origin">
              <div className="room-envelope-art"><BallotEnvelope phase="sealed" cue={passed ? "reveal" : "decline"} /></div>
            </div>
            {passed && <canvas ref={playRevealConfetti} className="room-confetti" aria-hidden="true" />}
          </>
        )}
        <div className="deck-ballot-reveal">
          <div className="room-result-line">
            <div>
              <p className="room-verdict-label">{final ? "Final vote" : passed ? "Advances to" : "Stage vote"}</p>
              <h2 ref={headingRef} tabIndex={-1} data-deck-context>{passed ? advanceTo ?? "Accepted" : "Rejected"}</h2>
            </div>
            <OutcomeStamp passed={passed} />
          </div>
          <p className="room-seal-status">{recorded ? "Recorded" : "Revealed"} · {row.total} {row.total === 1 ? "vote" : "votes"}</p>
          <VoteDistribution counts={row} />
          {!recorded && (
            <p className="room-vote-help">
              Discuss before recording.{final && " Applicants see the decision after release."}
            </p>
          )}
        </div>
      </div>
    );
  }

  const phase = row.outcome === "SEALED" ? "sealed" : row.outcome === "BLIND" ? "voting" : "waiting";
  return (
    <div className="room-voting">
      <div className="room-envelope-art">
        <BallotEnvelope phase={phase} cue={cue}>
          {phase === "voting" && (
            <p className="room-vote-number" data-long={row.total >= 100 || undefined}>
              <strong>{row.total}</strong>{" "}{row.total === 1 ? "vote cast" : "votes cast"}
            </p>
          )}
        </BallotEnvelope>
      </div>
      <h2 ref={headingRef} tabIndex={-1} data-deck-context>
        {phase === "waiting" ? "Voting is closed" : phase === "sealed" ? "Ballot sealed" : "Blind voting open"}
      </h2>
      {phase === "waiting" ? (
        <p>Members see this ballot only after voting opens.</p>
      ) : phase === "sealed" ? (
        <p>{row.total} {row.total === 1 ? "vote" : "votes"} locked in. The result is still hidden.</p>
      ) : (
        <>
          <div aria-hidden="true" className="room-turnout">
            <span style={{ transform: `scaleX(${Math.min(1, row.total / row.quorum)})` }} />
          </div>
          <p>{row.total >= row.quorum ? "Quorum met" : "Quorum"} · {row.quorum} required</p>
        </>
      )}
    </div>
  );
}
