// design-owner: client:MECG because this is the club's recruitment workspace under docs/DESIGN.md
import type { ReactNode } from "react";

// A quiet secondary disclosure for context that is not the current stage's work.
// No hooks, so server pages and the client controls share it.
export default function ScreeningDisclosure({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-xl bg-white inset-ring inset-ring-line">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        <span className="text-sm font-semibold text-mecg-navy">{title}</span>
        {meta && <span className="text-sm text-muted">{meta}</span>}
      </summary>
      <div className="border-t border-line px-4 py-4">{children}</div>
    </details>
  );
}
