import type { ReactNode } from "react";

const REVIEW_SECTIONS = [
  ["interviews", "Interview evidence"],
  ["decision", "Decision & approvals"],
  ["messages", "Messages"],
  ["history", "Activity history"],
] as const;
type PanelKey = "evidence" | (typeof REVIEW_SECTIONS)[number][0];

/** Keep the source application visible and forms mounted while consulting evidence. */
export default function DossierTabs({ contents, panels }: { contents: ReactNode; panels: Record<PanelKey, ReactNode> }) {
  return (
    <div className="application-reading-layout board-reading-layout">
      <section className="application-document" aria-label="Application responses" id="board-application">
        <nav className="reading-contents file-contents" aria-label="Jump to application section">
          {contents}
          <a className="file-review-jump" href="#board-review-tools" aria-label="Review & decision">Review</a>
        </nav>
        {panels.evidence}
      </section>
      <aside id="board-review-tools" className="application-review-rail board-review-rail" aria-label="Application review tools">
        <div className="file-tools-heading">
          <h2 className="text-xl font-semibold">Review &amp; decision</h2>
          <a className="file-review-jump" href="#board-application">Application</a>
        </div>
        {REVIEW_SECTIONS.filter(([key]) => panels[key] != null).map(([key, label]) => (
          <details key={key} className="reading-tool-section" open={key === "interviews" || key === "decision"}>
            <summary>{label}</summary>
            <div className="reading-tool-content">{panels[key]}</div>
          </details>
        ))}
        <a className="file-review-jump" href="#board-application">Return to application</a>
      </aside>
    </div>
  );
}
