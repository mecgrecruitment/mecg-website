// design-owner: client:MECG because this is the club's public rush site
import Image from "next/image";
import { GEARS_VIEWBOX, LARGE_GEAR, SMALL_GEAR } from "./mecg-gears";

function Gear({ gear, className }: { gear: typeof SMALL_GEAR | typeof LARGE_GEAR; className: string }) {
  return (
    <g className={className} style={{ transformOrigin: `${gear.cx}px ${gear.cy}px` }}>
      <path d={gear.body} fillRule="evenodd" />
      <path d={gear.ring} fillRule="evenodd" />
    </g>
  );
}

/** The four traits under the retreat photo. The logo gears turn as they pass, in CSS (see .rush-look-gears). */
export default function LookFor({ traits }: { traits: readonly (readonly [string, string])[] }) {
  return (
    <section id="what-we-look-for" className="rush-look" aria-labelledby="look-title">
      <div className="rush-look-hero">
        <Image src="/mecg/rush/retreat-lake.jpg" alt="The club together on a lake beach on a fall retreat" fill sizes="100vw" />
        <h2 id="look-title" className="rush-display">What We <span>Look For</span></h2>
      </div>
      <div className="rush-look-stage">
        <div className="rush-look-intro">
          <svg className="rush-look-gears" viewBox={GEARS_VIEWBOX} aria-hidden="true" focusable="false">
            <Gear gear={LARGE_GEAR} className="rush-look-gear-large" />
            <Gear gear={SMALL_GEAR} className="rush-look-gear-small" />
          </svg>
          <p>Every round of rush comes back to the same four things. None of them takes consulting experience.</p>
        </div>
        <ol role="list">
          {traits.map(([title, copy]) => (
            <li key={title}><h3 className="rush-display">{title}</h3><p>{copy}</p></li>
          ))}
        </ol>
      </div>
    </section>
  );
}
