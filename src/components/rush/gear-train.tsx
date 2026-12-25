// design-owner: client:MECG because this is the MECG club website under the club's own identity
// The logo's gears at work on the home page: one large gear turning behind the semester stage.
// Decorative only. Home's story.css turns them with the scroll; without motion they rest in mesh.

import type { CSSProperties } from "react";
import { STORY_GEAR as gear } from "./mecg-gears";

/** One gear on its own, cropped to its tips. */
export function SoloGear({ className }: { className: string }) {
  const reach = gear.tip + 0.5;
  return (
    <svg className={className} viewBox={`${(gear.cx - reach).toFixed(2)} ${(gear.cy - reach).toFixed(2)} ${(2 * reach).toFixed(2)} ${(2 * reach).toFixed(2)}`} aria-hidden="true" focusable="false">
      <g className="gear-spin" style={{ "--ratio": gear.ratio.toFixed(5), transformOrigin: `${gear.cx.toFixed(2)}px ${gear.cy.toFixed(2)}px` } as CSSProperties}>
        <path d={gear.body + gear.ring} fillRule="evenodd" />
      </g>
    </svg>
  );
}
