// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";
import type { ReactNode } from "react";

/**
 * Says what is missing and offers one next step. Pass `action` as a single link or
 * button; a second equal-weight action defeats the point of the component.
 */
export default function EmptyState({
  title,
  children,
  action,
  headingLevel = 3,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3 | 4;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="ws-empty">
      <Heading className="text-balance text-sm font-semibold text-mecg-navy">{title}</Heading>
      {children && <p className="text-pretty text-sm text-muted">{children}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
