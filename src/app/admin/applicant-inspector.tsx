"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity

import Link from "@/components/workspace-link";
import Inspector from "@/components/workspace/inspector";
import StatusChip from "@/components/workspace/status-chip";
import { canonicalMajor } from "@/lib/major";
import { evaluationSummary, nextActionFor } from "./roster-facts";
import type { PipelineApplication } from "./pipeline-board";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="text-sm text-mecg-navy">{children}</dd>
    </div>
  );
}

/**
 * Key facts for one applicant, from data the roster already holds. It mirrors the
 * dossier's blind rules: a panel-only viewer sees the applicant code (already in
 * `name`), never contact, resume state, photo or access needs, and only a Hash
 * panel viewer sees evaluation counts.
 */
export default function ApplicantInspector({
  application,
  open,
  blind,
  showEvaluations,
  dossierHref,
  position,
  onClose,
  onPrev,
  onNext,
}: {
  application: PipelineApplication | null;
  open: boolean;
  blind: boolean;
  showEvaluations: boolean;
  dossierHref: string;
  position?: string;
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}) {
  if (!application) return null;
  const summary = showEvaluations ? evaluationSummary(application.evaluations) : null;
  const major = canonicalMajor(application.major);
  return (
    <Inspector
      open={open}
      onClose={onClose}
      label="Applicant preview"
      eyebrow="Applicant"
      title={application.name}
      subtitle={blind ? undefined : application.contact}
      position={position}
      onPrev={onPrev}
      onNext={onNext}
      footer={<Link href={dossierHref} className="button-primary w-full text-sm">Open full dossier</Link>}
    >
      <div className="grid gap-4">
        {!blind && application.hasHeadshot && (
          // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route, no images.remotePatterns
          <img src={`/api/admin/applications/${application.id}/headshot`} alt="" className="size-16 rounded-full object-cover shadow-xs" />
        )}
        <dl className="grid gap-4">
          <Fact label="Stage"><StatusChip value={application.status} /></Fact>
          <Fact label="Next action">{nextActionFor(application.status, application.hasResume || blind)}</Fact>
          <Fact label="Submitted"><time dateTime={application.submittedAt}>{application.submittedLabel}</time></Fact>
          {major && <Fact label="Major">{major}</Fact>}
          <Fact label="Resume">
            <StatusChip kind="resume" value={blind ? "HIDDEN" : application.hasResume ? "ON_FILE" : "MISSING"} />
          </Fact>
          {showEvaluations && <Fact label="Evaluations">{summary ?? "Not available"}</Fact>}
          {!blind && application.hasAccessibilityRequest && (
            <Fact label="Accessibility request">
              <span className="text-pretty">On file. Read it in the dossier and arrange it before scheduling anything timed or in person.</span>
            </Fact>
          )}
        </dl>
      </div>
    </Inspector>
  );
}
