// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { CSSProperties, ReactNode } from "react";
import styles from "./placement-carousel.module.css";

type Row = readonly ReactNode[];

// A logo cell is at most 216px wide; keep the belt wider than the widest screen (about 3840px)
// even while it has slid one full run along.
const WIDEST_SCREEN = 3840;
const WIDEST_CELL = 216;
const tracksFor = (logos: number) => Math.max(2, Math.ceil(WIDEST_SCREEN / (logos * WIDEST_CELL)) + 1);

/**
 * Employer logos on two endless belts drifting in opposite directions. Each belt
 * repeats its logos enough times to stay full even on very wide screens, and the
 * loop has no seam; the repeats are hidden from assistive tech, which reads one
 * plain list. Hovering or focusing a belt
 * pauses it, and with Reduce Motion the logos sit still as a wrapped wall.
 */
export default function PlacementCarousel({ items }: { items: readonly ReactNode[] }) {
  const half = Math.ceil(items.length / 2);
  const rows: Row[] = items.length > 10 ? [items.slice(0, half), items.slice(half)] : [items];
  return (
    <div>
      <div className={styles.header}>
        <h2 id="placements-title" className="rush-display">Where members go next</h2>
        <p>Employers and other organizations in the MECG network.</p>
      </div>
      <div className={styles.belts}>
        {rows.map((row, index) => (
          <div key={index} className={styles.belt} tabIndex={0} role="group" aria-label={`Employer logos, row ${index + 1}. Focus pauses the movement.`} data-reverse={index % 2 ? "" : undefined} style={{ "--count": row.length, "--tracks": tracksFor(row.length) } as CSSProperties}>
            <div className={styles.run}>
              <ul className={styles.track} role="list" aria-label={index === 0 ? "Employers" : "More employers"}>{row}</ul>
              {Array.from({ length: tracksFor(row.length) - 1 }, (_, copy) => (
                <ul key={copy} className={styles.track} role="list" aria-hidden="true">{row}</ul>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
