// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { CSSProperties, ReactNode } from "react";
import styles from "./placement-carousel.module.css";

type Row = readonly ReactNode[];

/**
 * Employer logos on two endless belts drifting in opposite directions. Each belt
 * holds its logos twice so the loop has no seam; the copy is hidden from
 * assistive tech, which reads one plain list. Pointer or keyboard focus slows a
 * belt to a stop, and with Reduce Motion the logos sit still as a wrapped wall.
 */
export default function PlacementCarousel({ items }: { items: readonly ReactNode[] }) {
  const half = Math.ceil(items.length / 2);
  const rows: Row[] = items.length > 10 ? [items.slice(0, half), items.slice(half)] : [items];
  return (
    <div className={styles.inner}>
      <div className={styles.header}>
        <h2 id="placements-title" className="rush-display">Where members go next</h2>
        <p>Employers and other organizations in the MECG network.</p>
      </div>
      <div className={styles.belts}>
        {rows.map((row, index) => (
          <div key={index} className={styles.belt} data-reverse={index % 2 ? "" : undefined} style={{ "--count": row.length } as CSSProperties}>
            <div className={styles.run}>
              <ul className={styles.track} role="list" aria-label={index === 0 ? "Employers" : "More employers"}>{row}</ul>
              <ul className={styles.track} role="list" aria-hidden="true">{row}</ul>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
