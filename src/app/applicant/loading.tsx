// design-owner: client:mecg because the applicant portal follows docs/DESIGN.md tokens

// The applicant portal has no sidebar: a heading block, then the next-step card.
export default function Loading() {
  return <main className="applicant-shell mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 p-6" aria-busy="true" aria-label="Loading your application">
    <div className="grid gap-3" aria-hidden="true">
      <span className="skeleton-block" style={{ width: 140, height: 14 }} />
      <span className="skeleton-block" style={{ width: "min(420px, 80%)", height: 44 }} />
    </div>
    <div className="grid gap-4" aria-hidden="true">
      {[0, 1, 2].map((row) => <span key={row} className="skeleton-block" style={{ height: 96, borderRadius: 12 }} />)}
    </div>
    <p className="sr-only" role="status">Loading your application…</p>
  </main>;
}
