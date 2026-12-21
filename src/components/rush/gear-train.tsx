// design-owner: client:MECG because this is the MECG club website under the club's own identity
// The logo's gears at work on the home page. Two start the story, more join, and the orange one is the reader.
// Decorative only. Home's story.css turns them with the scroll; without motion they rest in mesh.

import type { CSSProperties } from "react";
import { STORY_TRAIN, TURN_TRAIN } from "./mecg-gears";
import TurnArrival from "./turn-arrival";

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

/** Behind the story's photo: the two founders' gears turn alone, then two more join. */
export function StoryTrain() {
  return (
    <svg className="story-train" viewBox="-186 -140 360 225" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
      {STORY_TRAIN.map((gear, index) => (
        <g key={gear.teeth} className="story-train-join" data-gear={index} style={{ transformOrigin: `${gear.cx.toFixed(2)}px ${gear.cy.toFixed(2)}px` }}>
          <GearShape gear={gear} />
        </g>
      ))}
    </svg>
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

/** The full stop of "MECG." as a gear. The real full stop stays in the text, so its box and its reading are unchanged. */
export function PeriodGear() {
  return <span className="gear-period">.<SoloGear size={0} className="gear-period-mark" /></span>;
}

/** The closing train: the club's gears wait until the reader's, in orange, rolls in and meshes. */
export function TurnTrain() {
  return (
    <TurnArrival>
      <svg viewBox="-164 -66 230 153" aria-hidden="true" focusable="false">
        {TURN_TRAIN.map((gear, index) => <GearShape key={gear.teeth} gear={gear} index={index} />)}
      </svg>
    </TurnArrival>
  );
}
