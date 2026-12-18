// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

// Stand-in for a workspace page while its data loads: a page header, then rows
// the height of the lists and tasks that replace them. The sidebar is not part of
// it; the layout keeps that on screen.
export default function WorkspaceSkeleton({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return <main className="workspace-stack mx-auto flex max-w-7xl flex-col" aria-busy="true" aria-label={label}>
    <div className="workspace-skeleton-header" aria-hidden="true">
      <span className="skeleton-block" style={{ width: 160, height: 14 }} />
      <span className="skeleton-block" style={{ width: "min(360px, 70%)", height: 40 }} />
      <span className="skeleton-block" style={{ width: "min(520px, 90%)", height: 14 }} />
    </div>
    <div className="workspace-skeleton-rows" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => <div key={index} className="workspace-skeleton-row">
        <span className="skeleton-block" style={{ width: 28, height: 28 }} />
        <span className="grid gap-2"><span className="skeleton-block" style={{ width: "55%", height: 16 }} /><span className="skeleton-block" style={{ width: "80%", height: 12 }} /></span>
        <span className="skeleton-block" style={{ width: 72, height: 28 }} />
      </div>)}
    </div>
    <p className="sr-only" role="status">{label}…</p>
  </main>;
}
