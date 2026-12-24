// design-owner: client:MECG because this is the MECG club website under the club's own identity
// The logo's gears at work on the home page: one large gear turning behind the semester stage.
// Decorative only. Home's story.css turns them with the scroll; without motion they rest in mesh.

import type { CSSProperties } from "react";
import { STORY_TRAIN } from "./mecg-gears";

type Gear = (typeof STORY_TRAIN)[number];

function GearShape({ gear, index, className }: { gear: Gear; index?: number; className?: string }) {
  return (
    <g className={className} data-gear={index}>
      <g className="gear-spin" style={{ "--ratio": gear.ratio.toFixed(5), transformOrigin: `${gear.cx.toFixed(2)}px ${gear.cy.toFixed(2)}px` } as CSSProperties}>
        <path d={gear.body + gear.ring} fillRule="evenodd" />
      </g>
    </g>
  );
}

/** One gear on its own, cropped to its tips. */
export function SoloGear({ size, className }: { size: 0 | 1 | 2 | 3; className: string }) {
  const gear = STORY_TRAIN[size];
  const reach = gear.tip + 0.5;
  return (
    <svg className={className} viewBox={`${(gear.cx - reach).toFixed(2)} ${(gear.cy - reach).toFixed(2)} ${(2 * reach).toFixed(2)} ${(2 * reach).toFixed(2)}`} aria-hidden="true" focusable="false">
      <GearShape gear={gear} />
    </svg>
  );
}
