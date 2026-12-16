import type { ReactNode } from "react";
import "./ballot-envelope.css";

// The folds are separate physical planes. Only the slip carries information.
// Never put a tally behind the flap. A closed ballot has no result in the DOM.
export function BallotEnvelope({
  phase,
  cue,
  children,
}: {
  phase: "waiting" | "voting" | "sealed";
  cue?: "open" | "seal" | "reveal" | "decline";
  children?: ReactNode;
}) {
  return (
    <div className="ballot-envelope" data-phase={phase} data-cue={cue} aria-hidden={children ? undefined : true}>
      <div className="envelope-packet">
        <div className="envelope-hinge" aria-hidden="true">
          <div className="envelope-lid" />
          <div className="envelope-lining" />
        </div>
        <div className="envelope-slip">{children}</div>
        <div className="envelope-pocket" aria-hidden="true">
          <div className="envelope-fold" />
        </div>
        {cue === "reveal" && (
          <div className="envelope-foil" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <i key={i} style={{ rotate: `${i * 20 + (i % 3) * 3}deg` }} />
            ))}
          </div>
        )}
        <div className="envelope-seal" aria-hidden="true">
          <div className="envelope-die" />
        </div>
      </div>
    </div>
  );
}
