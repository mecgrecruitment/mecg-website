// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";
import type { ReactNode } from "react";

/**
 * The bar that appears while rows are selected. It states the count (and, for
 * filtered lists, how many selected rows the current view hides) and hosts the
 * actions. Children render below the summary row, for a review step.
 */
export default function BulkActionBar({
  count,
  hiddenCount,
  actions,
  children,
  label = "Bulk actions",
}: {
  count: number;
  hiddenCount?: number;
  actions: ReactNode;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <section aria-label={label} className="ws-bulk-bar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" aria-live="polite">
          <span className="font-semibold">{count} selected</span>
          {hiddenCount !== undefined && <> · {hiddenCount} hidden</>}
        </p>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}
