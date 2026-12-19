// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

/** One placeholder bar. Decorative: wrap a group in SkeletonRegion so it is announced once. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`ws-skeleton block ${className}`} />;
}

/** Announces "Loading" once to assistive tech and hides the bars from it. */
export function SkeletonRegion({ label = "Loading", children, className = "" }: { label?: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

/** Table-shaped placeholder that matches DataTable's row rhythm, so the swap does not shift the page. */
export function TableSkeleton({ rows = 6, columns = 4, label = "Loading rows" }: { rows?: number; columns?: number; label?: string }) {
  return (
    <SkeletonRegion label={label} className="ws-table-skeleton">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="ws-table-skeleton-row" style={{ gridTemplateColumns: `1.6fr repeat(${Math.max(columns - 1, 1)}, 1fr)` }}>
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton key={column} className={column === 0 ? "h-4 w-3/4" : "h-3 w-1/2"} />
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}
