import "./dossier.css";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import Link from "@/components/workspace-link";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { combineRoundScores } from "@/lib/evaluation.js";
import { roundEvidence } from "@/lib/round-evidence";
import { CLASS_YEAR_LABELS, DECIDED_PIPELINE_STATUSES, isPipelineStatus, countWords, type ClassYear } from "@/lib/workflow";
import { applicantCode } from "@/lib/applicant-code";
import StatusPill from "@/components/status-pill";
import WorkspaceNav from "@/components/workspace-nav";
import DecisionForm, { ApprovalButton, OfferDeadlineForm, PreviewForm, ReleaseButton } from "../../decision-form";
import DossierTabs from "./tabs";
import RoundSummary from "./round-summary";
import PipelineStatusForm from "../../pipeline-status-form";
import { stageDestinations } from "../../pipeline-kanban";
import { canonicalMajor } from "@/lib/major";
import { formatEasternDateTime } from "@/lib/date-time";
import { applicationStatusLabel, decisionOutcomeLabel, decisionStatusLabel, evaluationStatusLabel, statusLabel } from "@/lib/labels";
import { loadRecruitmentRoster } from "../../recruitment-dashboard-data";
import { applicantDossierHref, dossierQueueLabel, filterDossierNavigationRows, sortDossierNavigationRows, validateRecruitmentReturnTo, type DossierNavigationRow } from "./dossier-navigation";
import { loadDossierEvaluations, loadDossierProfile } from "./dossier-data";
import { optionalWorkspaceRead } from "@/lib/workspace-read";
import { preloadWorkspaceNav } from "@/lib/workspace-nav-preload";

function httpUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

type ApplicationDossierRow = NonNullable<Awaited<ReturnType<typeof loadDossierProfile>>> & {
  offer_response: string | null;
  offer_responded_at: string | null;
  offer_expires_at: string | null;
};

type ResumeDocumentRow = {
  original_filename: string;
  verified_size: number | null;
  page_count: number | null;
  ready_at: string | null;
};

function resumeSize(size: number | null) {
  if (size === null) return null;
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;
}

type AuditEventRow = { id: number; actor_id: string | null; action: string; created_at: string; actor?: { display_name: string } | null };

type QueuePosition = { previousId: string | null; nextId: string | null; index: number; total: number; label: string };

function DossierStageControl({ applicationId, cycleId, status, canAdvance, nextHref }: { applicationId: string; cycleId: string; status: string; canAdvance: boolean; nextHref: string | null }) {
  if (stageDestinations(status, canAdvance).length === 0) return null;
  return (
    <details className="file-stage-control">
      <summary>Move to stage</summary>
      <div className="file-stage-fields">
        <PipelineStatusForm applicationId={applicationId} cycleId={cycleId} status={status} controlId="dossier" canAdvance={canAdvance} nextHref={nextHref} />
      </div>
    </details>
  );
}

function ApplicantNavigation({ previousId, nextId, index, total, label, returnTo }: QueuePosition & { returnTo: string }) {
  return (
    <nav aria-label="Applicant dossier navigation" className="file-navigation">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <Link href={returnTo} className="inline-flex min-h-11 items-center text-sm font-semibold text-mecg-orange-ink underline underline-offset-4">
          Back to Recruitment
        </Link>
        {index >= 0 && total > 0 && (
          <p className="text-sm text-muted" aria-live="polite">
            <span className="font-semibold tabular-nums text-mecg-navy">{index + 1} of {total}</span> · {label}
          </p>
        )}
      </div>
      <div className="file-siblings">
        {previousId ? (
          <Link href={applicantDossierHref(previousId, returnTo)} rel="prev" className="button-secondary text-sm" aria-label="Previous applicant">Previous</Link>
        ) : (
          <span className="button-secondary pointer-events-none text-sm opacity-45" aria-disabled="true" aria-label="Previous applicant">Previous</span>
        )}
        {nextId ? (
          <Link href={applicantDossierHref(nextId, returnTo)} rel="next" className="button-secondary text-sm" aria-label="Next applicant">Next</Link>
        ) : (
          <span className="button-secondary pointer-events-none text-sm opacity-45" aria-disabled="true" aria-label="Next applicant">Next</span>
        )}
      </div>
    </nav>
  );
}

function ResumePanel({
  applicationId,
  applicantName,
  hasResumePath,
  document,
  heightClass,
}: {
  applicationId: string;
  applicantName: string;
  hasResumePath: boolean;
  document: ResumeDocumentRow | null;
  heightClass: string;
}) {
  const details = document
    ? [
      resumeSize(document.verified_size),
      document.page_count ? `${document.page_count} ${document.page_count === 1 ? "page" : "pages"}` : null,
      document.ready_at ? `Verified ${formatEasternDateTime(document.ready_at)}` : null,
    ].filter(Boolean)
    : [];

  return (
    <div>
      <p className="text-sm font-semibold text-muted">Resume</p>
      {document ? (
        <div className="mt-2">
          <p className="break-words text-sm font-semibold text-mecg-navy">{document.original_filename}</p>
          {details.length > 0 && <p className="mt-1 text-sm text-muted">{details.join(" · ")}</p>}
          <div className="mt-3 overflow-hidden rounded-xl inset-ring inset-ring-line-strong">
            <iframe
              loading="lazy"
              src={`/api/admin/applications/${applicationId}/resume`}
              title={`${applicantName} resume`}
              className={`${heightClass} w-full bg-white`}
            />
            <div className="border-t border-line bg-wash p-2 text-center">
              <a
                className="text-sm font-semibold text-mecg-orange-ink"
                href={`/api/admin/applications/${applicationId}/resume`}
                target="_blank"
                rel="noreferrer"
              >
                Open in new tab ↗
              </a>
              <p className="mt-1 text-sm text-muted">If the preview does not load, open the PDF in a new tab.</p>
            </div>
          </div>
        </div>
      ) : hasResumePath ? (
        <p className="mt-2 text-sm text-danger" role="alert">The resume record is unavailable. Retry this page before review.</p>
      ) : (
        <p className="mt-2 text-sm text-muted">No resume on file.</p>
      )}
    </div>
  );
}

export default async function ApplicantDossier({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const requestedReturnTo = validateRecruitmentReturnTo(query.returnTo);
  const user = await requireAdmin();
  const supabase = await createClient();
  const [scope, { data: conflict, error: conflictError }] = await Promise.all([
    supabase.from("applications").select("id,cycle_id,pnm_id").eq("id", id).neq("status", "DRAFT").maybeSingle(),
    supabase.from("conflict_declarations").select("id").eq("application_id", id).eq("declarer_id", user.id).maybeSingle(),
  ]);
  if (scope.error) throw scope.error;
  if (!scope.data || scope.data.id !== id) notFound();
  const { cycle_id: cycleId, pnm_id: pnmId } = scope.data;
  const returnTo = withWorkspaceCycle(requestedReturnTo, cycleId);
  const canManageCycle = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  const canOperate = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS");
  const canPanel = hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS");
  const canDecide = hasPermission(user.memberships, cycleId, "DECIDE");
  const canRelease = hasPermission(user.memberships, cycleId, "RELEASE");
  const committeeOnly = canOperate && !canManageCycle && !canPanel;
  // Blind Hash review: a PANEL-only viewer (no MANAGE_CYCLE/RECRUITMENT_OPERATIONS) gets an
  // applicant code instead of a name, no contact/phone/LinkedIn/resume, and no evaluator
  // identity, matching blind screening's pseudonymous review. BOARD and OWNER are unaffected.
  const panelOnly = canPanel && !canManageCycle && !canOperate;
  if (!canManageCycle && !canPanel && !canOperate) redirect("/member");
  preloadWorkspaceNav(cycleId);

  // Fail closed: a failed lookup is indistinguishable from "no conflict declared", so it must not
  // fall through to the dossier.
  if (conflictError) console.error("conflict declaration lookup failed");
  if (conflictError || conflict) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6 sm:p-10">
        <p className="rounded-xl bg-wash p-5 text-sm leading-6 text-mecg-navy inset-ring inset-ring-line-strong">
          {conflictError
            ? "Your conflict-of-interest status for this applicant could not be verified, so their file is withheld. Try again in a moment."
            : "You have declared a conflict of interest on this applicant and are recused from viewing their file."}
        </p>
        <Link href={returnTo} className="text-sm font-semibold text-mecg-orange-ink underline underline-offset-4">
          Back to Recruitment
        </Link>
      </main>
    );
  }

  // Actor names arrive with the activity rows. The blind panel view never requests them.
  const auditEventsFor = (resource: "Application" | "Decision", ids: string[]) => panelOnly
    ? supabase.from("audit_events").select("id,actor_id,action,created_at").eq("resource", resource).in("resource_id", ids)
    : supabase.from("audit_events").select("id,actor_id,action,created_at,actor:profiles!audit_events_actor_id_fkey(display_name)").eq("resource", resource).in("resource_id", ids);
  const offerSelect: string = "offer_response,offer_responded_at,offer_expires_at";
  // One batch, only after the recusal check above. The committee view stops at the
  // resume and attendance, so it never requests evaluations, decisions or audit.
  // The blind panel view never requests the resume record.
  const [profile, roster, documentResult, checkinsResult, review] = await Promise.all([
    loadDossierProfile(supabase, cycleId, id, panelOnly ? "panel" : committeeOnly ? "committee" : "operator"),
    optionalWorkspaceRead(cycleId, "dossier_navigation", loadRecruitmentRoster(supabase, cycleId, panelOnly ? "panel" : "navigation")),
    panelOnly ? null
      : supabase
        .from("application_documents")
        .select("object_path,original_filename,verified_size,page_count,ready_at")
        .eq("application_id", id)
        .eq("status", "ATTACHED"),
    supabase.from("checkins").select("checked_in_at,events!inner(name,starts_at,cycle_id)").eq("pnm_id", pnmId).eq("events.cycle_id", cycleId),
    committeeOnly ? null : Promise.all([
      supabase.from("applications").select(offerSelect).eq("id", id).single(),
      supabase.from("application_responses").select("question_key,question_text,question_word_limit,response_text").eq("application_id", id),
      supabase.from("rounds").select("id,name,kind,status,weight,rubrics!rubrics_round_id_fkey(id,version,minimum_observed_criteria,rubric_criteria(id,name,description,weight,required,position))").eq("cycle_id", cycleId).order("name"),
      loadDossierEvaluations(supabase, cycleId, id, panelOnly),
      supabase
        .from("decisions")
        .select("id,application_id,outcome,status,reason,communication_preview,decision_approvals(id)")
        .eq("cycle_id", cycleId)
        .eq("application_id", id)
        .order("created_at", { ascending: false }),
      auditEventsFor("Application", [id]),
      panelOnly ? null
        : supabase.from("messages").select("id,kind,recipient,subject,delivered,created_at").eq("application_id", id).order("created_at", { ascending: false }),
      panelOnly ? null : supabase.rpc("applicant_prior_cycles", { target_application_id: id }),
    ]),
  ]);
  if (!profile || !isPipelineStatus(profile.status)) notFound();
  const application: ApplicationDossierRow = { ...profile, offer_response: null, offer_responded_at: null, offer_expires_at: null };
  const person = application.pnms;
  const headshotStoragePath = profile.headshot_storage_path;
  const displayName = person.name;
  const linkedinHref = person.linkedin_url ? httpUrl(person.linkedin_url) : null;
  const year = person.class_year && person.class_year in CLASS_YEAR_LABELS ? CLASS_YEAR_LABELS[person.class_year as ClassYear] : person.class_year;
  const isTerminal = DECIDED_PIPELINE_STATUSES.has(profile.status);
  const navigationRows: DossierNavigationRow[] = (roster ?? []).map((row) => ({
    id: row.id, status: row.status, submitted_at: row.submittedAt, hasResume: row.hasResume,
    pnms: { name: row.name, contact: row.contact, major: row.major },
  }));
  const filteredNavigationRows = sortDossierNavigationRows(filterDossierNavigationRows(navigationRows, returnTo), returnTo);
  const navigationIndex = filteredNavigationRows.findIndex((row) => row.id === application.id);
  const previousId = navigationIndex > 0 ? filteredNavigationRows[navigationIndex - 1]?.id ?? null : null;
  const nextId = navigationIndex >= 0 ? filteredNavigationRows[navigationIndex + 1]?.id ?? null : null;
  const queuePosition: QueuePosition = { previousId, nextId, index: navigationIndex, total: filteredNavigationRows.length, label: dossierQueueLabel(returnTo) };
  if (documentResult?.error) console.error("resume metadata lookup failed", documentResult.error);
  // The profile names the current resume, so only the attached row for that path is shown.
  const attachedDocument = application.resume_storage_path
    ? documentResult?.data?.find((row) => row.object_path === application.resume_storage_path)
    : undefined;
  const resumeDocument: ResumeDocumentRow | null = attachedDocument
    ? {
      original_filename: attachedDocument.original_filename,
      verified_size: attachedDocument.verified_size,
      page_count: attachedDocument.page_count,
      ready_at: attachedDocument.ready_at,
    }
    : null;
  if (checkinsResult.error) throw checkinsResult.error;
  const eventsAttended = checkinsResult.data.map((checkin) => checkin.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((event) => event.name);

  if (!review) {
    return (
      <main className="workspace-private workspace-stack applicant-dossier mx-auto flex max-w-5xl flex-col">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="file-heading">
              <h1 className="workspace-title">{person.name}</h1>
              <StatusPill tone={isTerminal ? "navy" : "neutral"}>{applicationStatusLabel(application.status)}</StatusPill>
            </div>
          </div>
        </header>
        <WorkspaceNav user={user} cycleId={cycleId} current="/admin" />
        <ApplicantNavigation {...queuePosition} returnTo={returnTo} />
        {canOperate && !isTerminal && <DossierStageControl applicationId={application.id} cycleId={cycleId} status={application.status} canAdvance={canManageCycle} nextHref={nextId ? withWorkspaceCycle(applicantDossierHref(nextId, returnTo), cycleId) : null} />}
        <section className="flex flex-col gap-4 rounded-xl bg-wash p-5 inset-ring inset-ring-line-strong">

          <dl className="grid gap-3 text-sm leading-6 text-mecg-navy sm:grid-cols-2">
            {person.preferred_name && <div><dt className="text-sm font-semibold text-muted">Preferred name</dt><dd>{person.preferred_name}</dd></div>}
            <div><dt className="text-sm font-semibold text-muted">Contact</dt><dd>{person.contact}</dd></div>
            {person.phone && <div><dt className="text-sm font-semibold text-muted">Phone</dt><dd>{person.phone}</dd></div>}
            {year && <div><dt className="text-sm font-semibold text-muted">Class year</dt><dd>{year}</dd></div>}
            {person.major && <div><dt className="text-sm font-semibold text-muted">Major</dt><dd>{person.major}</dd></div>}
            <div><dt className="text-sm font-semibold text-muted">Events attended</dt><dd>{eventsAttended.length ? eventsAttended.join(", ") : "None"}</dd></div>
            {person.linkedin_url && <div><dt className="text-sm font-semibold text-muted">LinkedIn</dt><dd>{linkedinHref ? <a className="underline decoration-mecg-navy/30 underline-offset-2 hover:decoration-mecg-navy" href={linkedinHref} target="_blank" rel="noreferrer">{person.linkedin_url}</a> : person.linkedin_url}</dd></div>}
          </dl>
          <ResumePanel
            applicationId={application.id}
            applicantName={person.name}
            hasResumePath={Boolean(application.resume_storage_path)}
            document={resumeDocument}
            heightClass="h-[560px]"
          />
        </section>
        <Link href={returnTo} className="text-sm font-semibold text-mecg-orange-ink underline underline-offset-4">Back to Recruitment</Link>
      </main>
    );
  }

  const [offerResult, responsesResult, roundsResult, evalAppResult, decisionsResult, applicationAuditResult, messagesResult, priorCyclesResult] = review;
  for (const result of [offerResult, responsesResult, roundsResult, evalAppResult, decisionsResult]) if (result.error) throw result.error;
  if (!offerResult.data) notFound();
  const offer = offerResult.data as unknown as Pick<ApplicationDossierRow, "offer_response" | "offer_responded_at" | "offer_expires_at">;
  application.offer_response = offer.offer_response;
  application.offer_responded_at = offer.offer_responded_at;
  application.offer_expires_at = offer.offer_expires_at;

  const responses = responsesResult.data ?? [];
  const rounds = (roundsResult.data ?? []).map((round) => ({ ...round, rubric: [...round.rubrics].sort((a, b) => b.version - a.version)[0] }));
  const assignments = evalAppResult.data?.evaluation_assignments ?? [];
  const decisions = decisionsResult.data ?? [];
  const visibleDecisions = decisions;

  const evaluationRounds = rounds.map((round) => {
    const criteria = round.rubric?.rubric_criteria ?? [];
    const evaluations = assignments.filter((assignment) => assignment.round_id === round.id).flatMap((assignment) => assignment.evaluations);
    const { aggregate, lockedEvaluations } = roundEvidence({ roundId: round.id, rubric: round.rubric, assignments });
    return { round, criteria, aggregate, lockedEvaluations, evaluations };
  });
  const finalScore = combineRoundScores(evaluationRounds.map(({ round, aggregate }) => ({ score: aggregate.score, weight: round.weight })));

  const decisionIds = decisions.map((decision) => decision.id);
  const decisionAuditResult = decisionIds.length
    ? await auditEventsFor("Decision", decisionIds)
    : { data: [], error: null };
  const auditEvents: AuditEventRow[] = [...(applicationAuditResult.data ?? []), ...(decisionAuditResult.data ?? [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  if (applicationAuditResult.error) console.error("application audit lookup failed", applicationAuditResult.error);
  if (decisionAuditResult.error) console.error("decision audit lookup failed", decisionAuditResult.error);
  const auditUnavailable = Boolean(applicationAuditResult.error || decisionAuditResult.error);
  if (messagesResult?.error) console.error("message log lookup failed", messagesResult.error);
  const messages = messagesResult?.data ?? [];
  if (priorCyclesResult?.error) console.error("prior cycle lookup failed", priorCyclesResult.error);
  const priorCycles = Array.isArray(priorCyclesResult?.data)
    ? priorCyclesResult.data.flatMap((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
      const row = entry as Record<string, unknown>;
      if (typeof row.cycleName !== "string" || typeof row.status !== "string") return [];
      return [{ cycleName: row.cycleName, status: row.status, submittedAt: typeof row.submittedAt === "string" ? row.submittedAt : null }];
    })
    : [];

  return (
    <main className="workspace-private workspace-stack applicant-dossier mx-auto flex max-w-7xl flex-col">
      <header className="flex flex-wrap items-start justify-between gap-4">
        {/* Never in the panelOnly branch: that view hides contact and the resume,
            and a face is candidate material. Plain <img>, same-origin route. */}
        <div className="flex items-center gap-4">
          {!panelOnly && headshotStoragePath && (
            // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route, no images.remotePatterns
            <img
              src={`/api/admin/applications/${application.id}/headshot`}
              alt=""
              className="size-14 shrink-0 rounded-full object-cover shadow-xs"
            />
          )}
          <div className="min-w-0">
            <div className="file-heading">
              <h1 className="workspace-title">{displayName}</h1>
              <StatusPill tone={isTerminal ? "navy" : "neutral"}>{applicationStatusLabel(application.status)}</StatusPill>
            </div>
            {(year || person.major || (!panelOnly && person.contact)) && (
              <div className="file-identity">
                {(person.major || year) && <p>{[person.major && canonicalMajor(person.major), year].filter(Boolean).join(" · ")}</p>}
                {!panelOnly && person.contact && <p>{person.contact}</p>}
              </div>
            )}
          </div>
        </div>
      </header>
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin" />
      <ApplicantNavigation {...queuePosition} returnTo={returnTo} />
      <div className="file-actions">
        {canOperate && !isTerminal && <DossierStageControl applicationId={application.id} cycleId={cycleId} status={application.status} canAdvance={canManageCycle} nextHref={nextId ? withWorkspaceCycle(applicantDossierHref(nextId, returnTo), cycleId) : null} />}
        <details className="reading-profile">
          <summary>Applicant details
            <span className="file-profile-summary">
              {eventsAttended.length} {eventsAttended.length === 1 ? "event" : "events"} attended
              {!panelOnly && (application.resume_storage_path ? " · Resume on file" : " · Resume missing")}
            </span>
            {!panelOnly && person.accessibility_notes && <strong className="file-access-flag">Accessibility request</strong>}
          </summary>
          <div className="mt-4 flex flex-col gap-4">

          {application.offer_response && (
            <div className="rounded-xl bg-white/70 p-3 text-sm inset-ring inset-ring-line">
              <p className="text-sm font-semibold text-muted">Offer response</p>
              <p className="mt-1 font-semibold text-mecg-navy">{statusLabel(application.offer_response)}</p>
              {application.offer_responded_at && (
                <time dateTime={application.offer_responded_at} className="mt-1 block text-sm text-muted">
                  Recorded {formatEasternDateTime(application.offer_responded_at)}
                </time>
              )}
            </div>
          )}
          <dl className="flex flex-col gap-3 text-sm leading-6 text-mecg-navy">
            {!panelOnly && (
              <div>
                <dt className="text-sm font-semibold text-muted">Applicant code</dt>
                <dd className="font-mono">{applicantCode(application.id)}</dd>
              </div>
            )}
            {!panelOnly && person.preferred_name && (
              <div>
                <dt className="text-sm font-semibold text-muted">Preferred name</dt>
                <dd>{person.preferred_name}</dd>
              </div>
            )}
            {!panelOnly && (
              <div>
                <dt className="text-sm font-semibold text-muted">Contact</dt>
                <dd>{person.contact}</dd>
              </div>
            )}
            {!panelOnly && person.phone && (
              <div>
                <dt className="text-sm font-semibold text-muted">Phone</dt>
                <dd>{person.phone}</dd>
              </div>
            )}
            {year && (
              <div>
                <dt className="text-sm font-semibold text-muted">Class year</dt>
                <dd>{year}</dd>
              </div>
            )}
            {person.major && (
              <div>
                <dt className="text-sm font-semibold text-muted">Major</dt>
                <dd>{person.major}</dd>
              </div>
            )}
            <div>
              <dt className="text-sm font-semibold text-muted">Events attended</dt>
              <dd>{eventsAttended.length ? eventsAttended.join(", ") : "None"}</dd>
            </div>
            {!panelOnly && person.linkedin_url && (
              <div>
                <dt className="text-sm font-semibold text-muted">LinkedIn</dt>
                <dd>
                  {linkedinHref ? (
                    <a className="underline decoration-mecg-navy/30 underline-offset-2 hover:decoration-mecg-navy" href={linkedinHref} target="_blank" rel="noreferrer">
                      {person.linkedin_url}
                    </a>
                  ) : person.linkedin_url}
                </dd>
              </div>
            )}
          </dl>

          {/* Collected at intake since the first cycle and read by nobody until
              now. An applicant declaring an access need and never hearing back
              is an accessibility failure, not a missing feature. */}
          {!panelOnly && person.accessibility_notes && (
            <div className="rounded-xl bg-mecg-blue/10 p-4 inset-ring inset-ring-mecg-blue/20">
              <p className="text-sm font-semibold text-mecg-blue">Accessibility request</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{person.accessibility_notes}</p>
              <p className="mt-2 text-sm text-muted">Arrange this before scheduling them for anything timed or in person.</p>
            </div>
          )}


        </div>
        </details>
      </div>

      <DossierTabs
        contents={<>
          {responses.length > 0 && <details>
            <summary>{responses.length} {responses.length === 1 ? "response" : "responses"}</summary>
            <ol>{responses.map((response, index) => <li key={response.question_key}>
              <a href={`#board-response-${index + 1}`}>{index + 1}. {response.question_text}</a>
            </li>)}</ol>
          </details>}
          {!panelOnly && <a href="#board-resume">Resume</a>}
        </>}
        panels={{
          evidence: (
            <>
              {responses.length === 0 && <p className="py-5 text-base text-muted">No responses on file.</p>}
              {responses.map((response, index) => (
                <article key={response.question_key} id={`board-response-${index + 1}`} className="reading-response">
                  <h2 className="font-medium text-mecg-navy">{response.question_text}</h2>
                  <p className="reading-answer whitespace-pre-wrap">{response.response_text}</p>
                  <p className="mt-2 text-sm text-muted">
                    {countWords(response.response_text)} words{response.question_word_limit ? ` · ${response.question_word_limit}-word limit` : ""}
                  </p>
                </article>
              ))}
              {!panelOnly && <details id="board-resume" className="reading-resume">
                <summary>Resume <span>{application.resume_storage_path ? "Open document" : "No document on file"}</span></summary>
                <ResumePanel
                  applicationId={application.id}
                  applicantName={displayName}
                  hasResumePath={Boolean(application.resume_storage_path)}
                  document={resumeDocument}
                  heightClass="h-[75vh] min-h-[480px]"
                />
              </details>}
            </>
          ),
          interviews: !canPanel ? (
            <p className="rounded-xl bg-wash p-5 text-sm leading-6 text-muted inset-ring inset-ring-line-strong">
              Round scores and evaluator ratings are visible to the Hash panel only, so nothing is shown here for your role.
            </p>
          ) : (
            <div className="file-evidence">
              {finalScore !== null && <p className="file-combined">
                Combined score <strong>{finalScore.toFixed(1)}<span> / 100</span></strong>
              </p>}
              {evaluationRounds.map(({ round, criteria, aggregate, evaluations, lockedEvaluations }) => (
                <RoundSummary key={round.id} name={round.name} aggregate={aggregate} locked={lockedEvaluations}
                  records={evaluations.length} hasRubric={Boolean(round.rubric)}>
                  {evaluations.map((evaluation) => (
                    <div key={evaluation.id} className="file-evaluation">
                      <p className="file-round-heading">
                        <strong>{!panelOnly && "evaluator" in evaluation && evaluation.evaluator && typeof evaluation.evaluator === "object"
                          && "display_name" in evaluation.evaluator && typeof evaluation.evaluator.display_name === "string"
                          ? evaluation.evaluator.display_name : "Evaluator"}</strong>
                        <span>{evaluation.voided_at ? "Voided" : evaluationStatusLabel(evaluation.status)} · v{evaluation.version}</span>
                      </p>
                      <dl>
                        {evaluation.criterion_ratings.map((rating) => (
                          <div key={rating.criterion_id}>
                            <dt>{criteria.find((c) => c.id === rating.criterion_id)?.name ?? `Criterion ${rating.criterion_id}`}</dt>
                            <dd>
                              <span>{rating.score === null ? "Not rated" : rating.score + " / 5"}</span>
                              {rating.note && <p>{rating.note}</p>}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </RoundSummary>
              ))}
              {evaluationRounds.length === 0 && <p className="text-sm text-muted">No evaluation rounds configured.</p>}
            </div>
          ),
          decision: (
            <div className="flex flex-col gap-4">
              {visibleDecisions.length === 0 && canDecide && (
                <div className="rounded-xl bg-wash p-5 inset-ring inset-ring-line-strong">
                  <p className="mb-3 text-sm text-muted">No decision yet.</p>
                  <DecisionForm cycleId={cycleId} applicationId={application.id} />
                </div>
              )}
              {visibleDecisions.length === 0 && !canDecide && (
                <p className="rounded-xl bg-wash p-5 text-sm leading-6 text-muted inset-ring inset-ring-line-strong">Decision controls are available only to authorized Hash panel members.</p>
              )}
              {visibleDecisions.map((decision) => (
                <div key={decision.id} className="flex flex-col gap-3 rounded-xl bg-wash p-5 inset-ring inset-ring-line-strong">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-mecg-navy">
                      {decisionOutcomeLabel(decision.outcome)} · {decisionStatusLabel(decision.status)}
                    </p>
                    <span className="tabular text-sm text-muted">{decision.decision_approvals.length}/2 approvals</span>
                  </div>
                  <p className="text-sm text-muted">{decision.reason}</p>
                  {!["LOCKED", "RELEASED"].includes(decision.status) && canDecide && <ApprovalButton decisionId={decision.id} />}
                  {decision.status === "LOCKED" && canRelease && <ReleaseButton decisionId={decision.id} />}
                  {canDecide && <PreviewForm decisionId={decision.id} cycleId={cycleId} current={decision.communication_preview} />}
                  {canDecide && decision.outcome === "OFFER" && ["LOCKED", "RELEASED"].includes(decision.status) && !application.offer_response && (
                    <OfferDeadlineForm applicationId={application.id} current={application.offer_expires_at} />
                  )}
                </div>
              ))}
            </div>
          ),
          messages: panelOnly ? null : (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">The delivery log stores message subjects and delivery metadata, but not message bodies.</p>
              {messages.map((message) => (
                <article key={message.id} className="rounded-xl bg-white px-4 py-3 inset-ring inset-ring-line">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="break-words text-sm font-semibold text-mecg-navy">{message.subject}</h2>
                      <p className="mt-1 text-sm text-muted">{statusLabel(message.kind)} · {message.recipient}</p>
                    </div>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm font-semibold ${message.delivered ? "bg-success-wash text-success" : "bg-danger-wash text-danger"}`}>
                      {message.delivered ? "Delivered" : "Failed"}
                    </span>
                  </div>
                  <time dateTime={message.created_at} className="mt-2 block tabular text-sm text-muted">{formatEasternDateTime(message.created_at)}</time>
                </article>
              ))}
              {!messages.length && <p className="text-sm text-muted">Nothing has been sent to this applicant yet.</p>}
            </div>
          ),
          history: (
            <div className="flex flex-col gap-2">
              {auditUnavailable && <p className="text-sm text-mecg-orange-ink">Activity could not be loaded. What is shown here may be incomplete.</p>}
              {!auditUnavailable && auditEvents.length === 0 && <p className="text-sm text-muted">No activity recorded, or you do not have permission to view activity for this cycle.</p>}
              {priorCycles.length > 0 && (
                <div className="mt-6">
                  <p className="text-sm font-semibold text-muted">Earlier applications</p>
                  <p className="mt-1 text-sm text-muted">
                    Applying again is not held against anyone. Screening reviewers and evaluators never see this.
                  </p>
                  <div className="mt-3 flex flex-col gap-2">
                    {priorCycles.map((prior) => (
                      <div key={`${prior.cycleName}-${prior.status}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl bg-white px-4 py-3 inset-ring inset-ring-line">
                        <span className="text-sm font-semibold text-mecg-navy">{prior.cycleName}</span>
                        <span className="text-sm text-muted">{applicationStatusLabel(prior.status)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {auditEvents.map((event) => (
                <div key={event.id} className="flex items-start justify-between gap-3 rounded-xl bg-wash px-4 py-3 text-sm inset-ring inset-ring-line">
                  <div>
                    <p className="font-medium text-mecg-navy">{statusLabel(event.action)}</p>
                    <p className="text-sm text-muted">{event.actor_id ? panelOnly ? "Staff" : (event.actor?.display_name ?? "Unknown board member") : "System"}</p>
                  </div>
                  <time className="shrink-0 tabular text-sm text-muted">{formatEasternDateTime(event.created_at)}</time>
                </div>
              ))}
            </div>
          ),
        }}
      />

      <Link href={returnTo} className="text-sm font-semibold text-mecg-orange-ink underline underline-offset-4">
        Back to Recruitment
      </Link>
    </main>
  );
}
