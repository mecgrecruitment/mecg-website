// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";
import type { ReactNode } from "react";
import { formatEasternDateTime } from "@/lib/date-time";
import { sortTimeline } from "./timeline-logic";

export type TimelineEntry = {
  id: string;
  /** ISO timestamp. */
  at: string;
  /** Who did it. Pass "System" for automated steps; blind viewers get a generic label upstream. */
  actor: string;
  label: string;
  detail?: ReactNode;
};

export default function Timeline({
  entries,
  order = "newest",
  empty = "No activity yet.",
  label = "Activity",
}: {
  entries: readonly TimelineEntry[];
  order?: "newest" | "oldest";
  empty?: ReactNode;
  label?: string;
}) {
  if (entries.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ol aria-label={label} className="ws-timeline">
      {sortTimeline(entries, order).map((entry) => (
        <li key={entry.id} className="ws-timeline-item">
          <p className="text-sm font-medium text-mecg-navy">{entry.label}</p>
          <p className="text-xs text-muted">
            {entry.actor} · <time dateTime={entry.at} className="tabular">{formatEasternDateTime(entry.at)}</time>
          </p>
          {entry.detail && <div className="mt-1 text-sm text-muted">{entry.detail}</div>}
        </li>
      ))}
    </ol>
  );
}
