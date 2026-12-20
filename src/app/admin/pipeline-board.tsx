"use client";

import "./recruitment-room.css";

import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "@/components/workspace-link";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { advancementReceipt, canSelectForAdvancement, snapshotAdvancement } from "./pipeline-selection";
import PipelineStatusForm from "./pipeline-status-form";
import { matchesApplicant } from "./recruitment-roster-search";
import {
  canMoveApplication,
  kanbanDropStatuses,
  moveApplicationInBoard,
} from "./pipeline-kanban";
import { requestPipelineMove } from "./pipeline-move";
import StatusPill from "@/components/status-pill";
import SegmentedControl from "@/components/segmented-control";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { applicationStatusLabel } from "@/lib/labels";
import { canonicalMajor } from "@/lib/major";
import {
  DECIDED_PIPELINE_STATUSES,
  PIPELINE_STATUSES,
  isPipelineStatus,
  type PipelineStatus,
} from "@/lib/workflow";
import { authorizedFetch, fetchJsonWithTimeout, RequestTimeoutError } from "@/lib/client-fetch";

const PipelineStageColumns = dynamic(() => import("./pipeline-stage-columns"), {
  loading: () => <p role="status" className="p-4 text-sm text-muted">Loading stages…</p>,
});

export type PipelineApplication = {
  id: string;
  status: PipelineStatus;
  name: string;
  contact: string;
  major: string;
  submittedAt: string;
  submittedLabel: string;
  hasResume: boolean;
  hasHeadshot: boolean;
};

type ApplicantView = "ALL" | "PIPELINE";
type ResumeFilter = "ALL" | "ON_FILE" | "MISSING";
type StatusFilter = "ALL" | "DECIDED" | PipelineStatus;
type RosterSort = "NAME" | "MAJOR" | "NEWEST" | "OLDEST";
export type BoardStage = "ALL" | PipelineStatus;
type ReviewQueue = "ALL" | "SUBMITTED" | "MISSING_RESUME" | "FINAL_REVIEW";

function rosterLocation(params: Pick<URLSearchParams, "get">): { view: ApplicantView; query: string; statusFilter: StatusFilter; resumeFilter: ResumeFilter; sort: RosterSort; showDecided: boolean; page: number; stage: BoardStage | null } {
  const stage = params.get("stage");
  const filter = params.get("filter");
  const resume = params.get("resume");
  const order = params.get("sort");
  const page = Number(params.get("page"));
  return {
    view: params.get("view") === "PIPELINE" ? "PIPELINE" : "ALL",
    query: params.get("query") ?? "",
    statusFilter: filter && (isPipelineStatus(filter) || filter === "DECIDED") ? filter : "ALL",
    resumeFilter: resume === "ON_FILE" || resume === "MISSING" ? resume : filter === "MISSING_RESUME" ? "MISSING" : "ALL",
    sort: order === "MAJOR" || order === "NEWEST" || order === "OLDEST" ? order : "NAME",
    showDecided: params.get("decided") === "1",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    stage: stage === "ALL" || (stage && isPipelineStatus(stage) && !DECIDED_PIPELINE_STATUSES.has(stage)) ? stage : null,
  };
}

const ROSTER_PAGE_SIZE = 30;
const majorCollator = new Intl.Collator(undefined, { sensitivity: "base" });
const DECIDED_STATUSES = PIPELINE_STATUSES.filter((status) => DECIDED_PIPELINE_STATUSES.has(status));

// The work an officer clears, in the order they usually clear it. Each queue is
// a roster filter, so it shares the URL, back button, and dossier navigation.
const REVIEW_QUEUES: { key: ReviewQueue; label: string; filter?: string }[] = [
  { key: "ALL", label: "All applicants" },
  { key: "SUBMITTED", label: "Needs eligibility review", filter: "SUBMITTED" },
  { key: "MISSING_RESUME", label: "Missing resume", filter: "MISSING_RESUME" },
  { key: "FINAL_REVIEW", label: "Up for a vote", filter: "FINAL_REVIEW" },
];

function activeQueue(statusFilter: StatusFilter, resumeFilter: ResumeFilter): ReviewQueue | null {
  if (resumeFilter === "MISSING") return statusFilter === "ALL" ? "MISSING_RESUME" : null;
  if (resumeFilter !== "ALL") return null;
  if (statusFilter === "ALL") return "ALL";
  return statusFilter === "SUBMITTED" || statusFilter === "FINAL_REVIEW" ? statusFilter : null;
}

function ReviewQueues({ applications, current, hrefFor, onPick, blind }: {
  blind: boolean;
  applications: PipelineApplication[];
  current: ReviewQueue | null;
  hrefFor: (filter?: string) => string;
  onPick: (url: URL) => void;
}) {
  const counts: Record<ReviewQueue, number> = { ALL: applications.length, SUBMITTED: 0, MISSING_RESUME: 0, FINAL_REVIEW: 0 };
  for (const application of applications) {
    if (application.status === "SUBMITTED") counts.SUBMITTED++;
    if (application.status === "FINAL_REVIEW") counts.FINAL_REVIEW++;
    if (!blind && !application.hasResume) counts.MISSING_RESUME++;
  }
  const queues = REVIEW_QUEUES.filter((queue) =>
    (queue.key !== "MISSING_RESUME" || !blind) && (queue.key === "ALL" || counts[queue.key] > 0 || current === queue.key));
  return (
    <nav className="review-queues" aria-label="Review queues">
      <label className="review-queue-picker">
        <span aria-hidden="true">
          {queues.find((queue) => queue.key === current)?.label ?? "Review queues"}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <select className="select-control" aria-label="Review queue" value={current ?? ""}
          onChange={(event) => {
            const queue = queues.find((option) => option.key === event.target.value);
            if (queue) onPick(new URL(hrefFor(queue.filter), window.location.href));
          }}>
          {!current && <option value="" disabled>Choose a review queue</option>}
          {queues.map((queue) => <option key={queue.key} value={queue.key}>{queue.label} ({counts[queue.key]})</option>)}
        </select>
      </label>
      <ul>
        {queues.map((queue) => (
          <li key={queue.key}>
            <a
              data-roster-queue
              href={hrefFor(queue.filter)}
              className="review-queue"
              aria-current={current === queue.key ? "true" : undefined}
              data-tone={queue.key === "ALL" ? undefined : "attention"}
            >
              <span>{queue.label}</span>
              <span className="review-queue-count">{counts[queue.key]}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ApplicantRoster({
  blind,
  search,
  bulk,
  applications,
  total,
  matchCount,
  page,
  pageCount,
  onPageChange,
  canAdvance,
  cycleId,
  statusFilter,
  resumeFilter,
  sort,
  onStatusFilterChange,
  onResumeFilterChange,
  onSortChange,
  onClearFilters,
  hasFilters,
  selectedIds,
  onToggleSelected,
  selectionPending,
  returnTo,
}: {
  blind: boolean;
  search: React.ReactNode;
  bulk: React.ReactNode;
  applications: PipelineApplication[];
  total: number;
  matchCount: number;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  canAdvance: boolean;
  cycleId: string;
  statusFilter: StatusFilter;
  resumeFilter: ResumeFilter;
  sort: RosterSort;
  onStatusFilterChange: (filter: StatusFilter) => void;
  onResumeFilterChange: (filter: ResumeFilter) => void;
  onSortChange: (sort: RosterSort) => void;
  onClearFilters: () => void;
  hasFilters: boolean;
  selectedIds: Set<string>;
  onToggleSelected: (applicationId: string) => void;
  selectionPending: boolean;
  returnTo: string;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const filterSummary = [
    statusFilter === "DECIDED" ? "Decided or withdrawn" : statusFilter !== "ALL" ? applicationStatusLabel(statusFilter) : "",
    resumeFilter === "MISSING" ? "Missing resume" : resumeFilter === "ON_FILE" ? "Resume on file" : "",
    sort === "MAJOR" ? "Major (A-Z)" : sort === "NEWEST" ? "Newest first" : sort === "OLDEST" ? "Oldest first" : "",
  ].filter(Boolean);
  return (
    <div>
      <div className="applicant-roster-toolbar">
        <div className="applicant-roster-filters">
          {search}
          <button type="button" className="applicant-filter-toggle" aria-expanded={filtersOpen}
            aria-controls={filtersId} onClick={() => setFiltersOpen(!filtersOpen)}>
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M2 6h3m4 0h9M2 14h9m4 0h3" /><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/>
            </svg>
            Filters<span className="sr-only"> and sort</span>
          </button>
          <div className="applicant-filter-fields" id={filtersId}>
            <label className="text-xs font-medium text-muted">
              <span className="sr-only">Status</span>
              <select
                value={statusFilter}
                onChange={(event) => {
                  const value = event.target.value;
                  onStatusFilterChange(value === "DECIDED" || isPipelineStatus(value) ? value : "ALL");
                }}
                className="select-control text-sm"
              >
                <option value="ALL">All statuses</option>
                <option value="DECIDED">Decided or withdrawn</option>
                {PIPELINE_STATUSES.map((status) => (
                  <option key={status} value={status}>{applicationStatusLabel(status)}</option>
                ))}
              </select>
            </label>
            {!blind && <label className="text-xs font-medium text-muted">
              <span className="sr-only">Resume</span>
              <select
                value={resumeFilter}
                onChange={(event) => {
                  const value = event.target.value;
                  onResumeFilterChange(value === "ON_FILE" || value === "MISSING" ? value : "ALL");
                }}
                className="select-control text-sm"
              >
                <option value="ALL">All resumes</option>
                <option value="ON_FILE">Resume on file</option>
                <option value="MISSING">Missing resume</option>
              </select>
            </label>}
            <label className="text-xs font-medium text-muted">
              <span className="sr-only">Sort</span>
              <select
                value={sort}
                onChange={(event) => {
                  const value = event.target.value;
                  onSortChange(value === "MAJOR" || value === "NEWEST" || value === "OLDEST" ? value : "NAME");
                }}
                className="select-control text-sm"
              >
                <option value="NAME">{blind ? "Code (A-Z)" : "Name (A-Z)"}</option>
                {!blind && <option value="MAJOR">Major (A-Z)</option>}
                <option value="NEWEST">Newest first</option>
                <option value="OLDEST">Oldest first</option>
              </select>
            </label>
          </div>
          {!filtersOpen && filterSummary.length > 0 && <p className="applicant-filter-summary">{filterSummary.join(" · ")}</p>}
        </div>
        <div className="applicant-roster-pagination">
          <div className="applicant-roster-results">
            <p className="text-sm text-muted" aria-live="polite">
              {pageCount > 1
                ? `${(page - 1) * ROSTER_PAGE_SIZE + 1}–${(page - 1) * ROSTER_PAGE_SIZE + applications.length} of ${matchCount} matches`
                : `Showing ${matchCount} of ${total}`}
            </p>
            {hasFilters && matchCount > 0 && <button type="button" className="applicant-text-action" onClick={onClearFilters}>Clear filters</button>}
          </div>
          {bulk}
          {pageCount > 1 && (
            <nav aria-label="Applicant roster pages" className="flex gap-2">
              <button type="button" className="button-secondary text-sm aria-disabled:opacity-50" aria-disabled={page === 1} onClick={() => { if (page > 1) onPageChange(page - 1); }}>Previous</button>
              <button type="button" className="button-secondary text-sm aria-disabled:opacity-50" aria-disabled={page === pageCount} onClick={() => { if (page < pageCount) onPageChange(page + 1); }}>Next</button>
            </nav>
          )}
        </div>
      </div>

      {applications.length ? (
        <>
          <div className="applicant-roster-row applicant-roster-columns" data-selectable={canAdvance ? "" : undefined} aria-hidden="true">
            <span className="applicant-identity">{blind ? "Applicant code" : "Applicant"}</span>
            {!blind && <span className="applicant-major">Major</span>}
            <span className="applicant-stage">Stage</span>
            <span className="applicant-date">Submitted</span>
            {!blind && <span className="applicant-resume">Resume</span>}
            <span className="applicant-open" />
          </div>
          <ul className="applicant-roster" aria-label="All applicants" data-selectable={canAdvance ? "" : undefined}>
            {applications.map((application) => (
              <li key={application.id} className="applicant-roster-row" data-selected={selectedIds.has(application.id) ? "" : undefined}>
                {canAdvance && (canSelectForAdvancement(application.status) ? (
                    <label className="applicant-select">
                      <input
                        type="checkbox"
                        disabled={selectionPending}
                        checked={selectedIds.has(application.id)}
                        onChange={() => onToggleSelected(application.id)}
                        className="h-5 w-5 accent-mecg-navy"
                      />
                      <span className="sr-only">Select {application.name}</span>
                    </label>
                  ) : null)}
                <div className="applicant-identity">
                  <div className="min-w-0">
                    <NextLink href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)} prefetch={false} className="applicant-name">
                      {application.name}
                    </NextLink>
                    {!blind && application.contact && <p className="applicant-contact">{application.contact}</p>}
                  </div>
                </div>
                {!blind && <p className="applicant-major" data-unknown={!application.major.trim() || undefined}>
                  {canonicalMajor(application.major) || "Not provided"}
                </p>}
                <div className="applicant-stage" data-status={application.status}>
                  <StatusPill tone={application.status === "FINAL_REVIEW" ? "orange" : "neutral"}>{applicationStatusLabel(application.status)}</StatusPill>
                </div>
                <time className="applicant-date" dateTime={application.submittedAt}><span className="applicant-field-label">Submitted </span>{application.submittedLabel}</time>
                {!blind && <p className={`applicant-resume ${application.hasResume ? "text-muted" : "text-mecg-orange-ink"}`}>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={application.hasResume ? "M3 8l3 3 7-7" : "M8 2 1 14h14L8 2z M8 6v3 M8 11v.2"} />
                  </svg>
                  <span><span className="applicant-field-label">Resume </span>{application.hasResume ? "on file" : "missing"}</span>
                </p>}
                <svg className="applicant-open" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-semibold text-mecg-navy">
            {total === 0 ? "No submitted applicants in this cycle yet." : "No applicants match these filters."}
          </p>
          {hasFilters && <button type="button" className="applicant-text-action" onClick={onClearFilters}>Clear filters</button>}
        </div>
      )}
    </div>
  );
}

function PipelineBoardInner({
  applications,
  canOperate: operator,
  canAdvance: manager,
  cycleId,
  blind = false,
}: {
  applications: PipelineApplication[];
  canOperate: boolean;
  canAdvance: boolean;
  cycleId: string;
  blind?: boolean;
}) {
  const [unconfirmedMove, setUnconfirmedMove] = useState("");
  const canOperate = operator && !unconfirmedMove;
  const canAdvance = manager && !unconfirmedMove;
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const location = rosterLocation(searchParams);
  if (blind) {
    location.resumeFilter = "ALL";
    if (location.sort === "MAJOR") location.sort = "NAME";
  }
  const locationKey = JSON.stringify(location);
  const [lastLocationKey, setLastLocationKey] = useState(locationKey);
  const [boardApplications, setBoardApplications] = useState(applications);
  const [applicationSource, setApplicationSource] = useState(applications);
  const [view, setView] = useState<ApplicantView>(location.view);
  const [query, setQuery] = useState(location.query);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(location.statusFilter);
  const [resumeFilter, setResumeFilter] = useState<ResumeFilter>(location.resumeFilter);
  const [sort, setSort] = useState<RosterSort>(location.sort);
  const [requestedPage, setRequestedPage] = useState(location.page);
  const [showDecided, setShowDecided] = useState(location.showDecided);
  const [stage, setStage] = useState<BoardStage | null>(location.stage);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [advanceReview, setAdvanceReview] = useState<ReturnType<typeof snapshotAdvancement> | null>(null);
  const [showSelected, setShowSelected] = useState(false);
  const rosterRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const advanceReviewRef = useRef<HTMLDivElement>(null);
  const advanceTriggerRef = useRef<HTMLButtonElement>(null);
  const advanceResultRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (advanceReview) {
      advanceReviewRef.current?.focus();
      advanceReviewRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [advanceReview]);
  const [advancePending, setAdvancePending] = useState(false);
  const [advanceNotice, setAdvanceNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  useEffect(() => {
    if (advanceNotice && !advancePending && !advanceReview) advanceResultRef.current?.focus();
  }, [advanceNotice, advancePending, advanceReview]);
  const [draggingApplicationId, setDraggingApplicationId] = useState<string | null>(null);
  const [movingIds, setMovingIds] = useState<Set<string>>(new Set());
  const [pendingMoveTargets, setPendingMoveTargets] = useState<Map<string, PipelineStatus>>(new Map());
  const [moveNotice, setMoveNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const dragHandleElements = useRef(new Map<string, HTMLButtonElement>());

  // A queue selection resets local filters even if its URL is already
  // current. The narrow picker and wide links preserve the same selection.
  const chooseQueue = useCallback((url: URL) => {
    if (url.href !== window.location.href) {
      window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    const next = rosterLocation(url.searchParams);
    setView(next.view);
    setQuery(next.query);
    setStatusFilter(next.statusFilter);
    setResumeFilter(next.resumeFilter);
    setSort(next.sort);
    setRequestedPage(next.page);
    setShowDecided(next.showDecided);
    setStage(next.stage);
    setShowSelected(false);
    setAdvanceReview(null);
    rosterRef.current?.focus({ preventScroll: true });
    rosterRef.current?.scrollIntoView({ block: "start" });
  }, []);

  useEffect(() => {
    const openQueue = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
      const link = event.target.closest("a[data-roster-queue]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.searchParams.get("cycleId") !== cycleId) return;
      event.preventDefault();
      chooseQueue(url);
    };
    document.addEventListener("click", openQueue);
    return () => document.removeEventListener("click", openQueue);
  }, [chooseQueue, cycleId]);

  // Next preserves this client instance on query-only navigation. Apply the
  // requested queue before rendering; retain selected IDs and their hidden count,
  // but require a fresh advancement review after the visible context changes.
  if (lastLocationKey !== locationKey) {
    setLastLocationKey(locationKey);
    setView(location.view);
    setQuery(location.query);
    setStatusFilter(location.statusFilter);
    setResumeFilter(location.resumeFilter);
    setSort(location.sort);
    setRequestedPage(location.page);
    setShowDecided(location.showDecided);
    setStage(location.stage);
    setShowSelected(false);
    setAdvanceReview(null);
  }

  if (applicationSource !== applications) {
    setApplicationSource(applications);
    if (!advancePending) {
      const stillEligible = new Set(applications.filter((row) => canSelectForAdvancement(row.status)).map((row) => row.id));
      const retained = new Set(Array.from(selectedIds).filter((id) => stillEligible.has(id)));
      setSelectedIds(retained);
      if (!retained.size) setShowSelected(false);
      setAdvanceReview(null);
    }
    setBoardApplications(applications.map((application) => {
      const pendingStatus = pendingMoveTargets.get(application.id);
      return pendingStatus ? { ...application, status: pendingStatus } : application;
    }));
  }

  function rememberDragHandle(applicationId: string, element: HTMLButtonElement | null) {
    if (element) dragHandleElements.current.set(applicationId, element);
    else dragHandleElements.current.delete(applicationId);
  }

  function startDragging(start: DragStart) {
    setDraggingApplicationId(start.draggableId);
    setMoveNotice(null);
  }

  async function finishDragging(result: DropResult) {
    setDraggingApplicationId(null);
    const destinationStatus = result.destination?.droppableId;
    if (!destinationStatus || result.source.droppableId === destinationStatus) return;

    const application = boardApplications.find((candidate) => candidate.id === result.draggableId);
    if (!canOperate || advancePending || !application || movingIds.has(application.id) || !canMoveApplication(application.status, destinationStatus, canAdvance)) return;

    const previousStatus = application.status;
    setMoveNotice(null);
    setPendingMoveTargets((current) => new Map(current).set(application.id, destinationStatus));
    setMovingIds((current) => new Set(current).add(application.id));
    setBoardApplications((current) => moveApplicationInBoard(current, application.id, destinationStatus));

    try {
      const result = await requestPipelineMove({
        cycleId, applicationId: application.id, status: destinationStatus, expectedStatus: previousStatus,
      });
      if (result.kind === "saved") {
        setMoveNotice({ kind: "success", message: `${application.name} · ${result.message}` });
        router.refresh();
        return;
      }
      setBoardApplications((current) => current.map((candidate) =>
        candidate.id === application.id && candidate.status === destinationStatus
          ? { ...candidate, status: previousStatus }
          : candidate,
      ));
      if (result.kind === "unknown") {
        setUnconfirmedMove(`${application.name} · ${result.message}`);
        setAdvanceReview(null);
        setSelectedIds(new Set());
        setShowSelected(false);
        return;
      }
      setMoveNotice({ kind: "error", message: result.message });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => dragHandleElements.current.get(application.id)?.focus());
      });
    } finally {
      setPendingMoveTargets((current) => {
        const next = new Map(current);
        next.delete(application.id);
        return next;
      });
      setMovingIds((current) => {
        const next = new Set(current);
        next.delete(application.id);
        return next;
      });
    }
  }

  function toggleSelected(applicationId: string) {
    if (advancePending) return;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(applicationId)) next.delete(applicationId);
      else next.add(applicationId);
      return next;
    });
    setAdvanceReview(null);
    setAdvanceNotice(null);
  }

  async function advanceToSpeedDating(ids: string[]) {
    if (!canAdvance || advancePending || ids.length === 0) return;
    const count = ids.length;
    setAdvancePending(true);
    setAdvanceNotice(null);
    try {
      const { response, body } = await fetchJsonWithTimeout("/api/admin/rush", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADVANCE_SPEED_DATING", cycleId, applicationIds: ids }),
      }, 15_000, authorizedFetch);
      if (!response.ok) {
        if (response.status >= 500 || response.status === 408) throw new RequestTimeoutError();
        throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Could not advance applicants");
      }
      const result = advancementReceipt(body, count);
      if (!result) throw new RequestTimeoutError();
      const assignments = result.newAssignments;
      const notifications = result.notificationsEnqueued;
      setAdvanceNotice({ kind: "success", message: `Advanced ${count} applicant${count === 1 ? "" : "s"}, created ${assignments} assignment${assignments === 1 ? "" : "s"}, and queued ${notifications} notification${notifications === 1 ? "" : "s"}.` });
      setSelectedIds(new Set());
      setAdvanceReview(null);
      setShowSelected(false);
      router.refresh();
    } catch (error) {
      if (error instanceof RequestTimeoutError || error instanceof TypeError) {
        setAdvanceReview(null);
        setSelectedIds(new Set());
        setShowSelected(false);
        setAdvanceNotice({ kind: "error", message: "Advancement could not be confirmed. Some changes may already be saved. Refresh the board and check the Speed Dating roster before reviewing another cohort." });
        router.refresh();
      } else setAdvanceNotice({ kind: "error", message: error instanceof Error ? error.message : "Could not advance applicants" });
    } finally {
      setAdvancePending(false);
    }
  }

  const searchResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (view !== "PIPELINE" || !term) return boardApplications;
    return boardApplications.filter((application) => matchesApplicant(application, term));
  }, [boardApplications, query, view]);
  // Per-column filter for the stage board. "Application in" holds most of the
  // cycle at the start, and the page-level search sits a long scroll away.
  const [columnQueries, setColumnQueries] = useState<Partial<Record<PipelineStatus, string>>>({});

  const sortedApplications = useMemo(() => {
    const rows = [...boardApplications];
    if (sort === "MAJOR") {
      const majors = new Map(rows.map((application) => [application.id, canonicalMajor(application.major)]));
      return rows.sort((a, b) =>
        (a.major ? 0 : 1) - (b.major ? 0 : 1) ||
        majorCollator.compare(majors.get(a.id) ?? "", majors.get(b.id) ?? "") ||
        a.name.localeCompare(b.name));
    }
    if (sort === "NEWEST") return rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    if (sort === "OLDEST") return rows.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }, [boardApplications, sort]);

  const rosterApplications = useMemo(() => {
    const term = query.trim().toLowerCase();
    return sortedApplications.filter((application) => {
      if (showSelected) return selectedIds.has(application.id);
      if (statusFilter === "DECIDED") {
        if (!DECIDED_PIPELINE_STATUSES.has(application.status)) return false;
      } else if (statusFilter !== "ALL" && application.status !== statusFilter) return false;
      if (resumeFilter === "ON_FILE" && !application.hasResume) return false;
      if (resumeFilter === "MISSING" && application.hasResume) return false;
      return !term || matchesApplicant(application, term);
    });
  }, [query, resumeFilter, selectedIds, showSelected, sortedApplications, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(rosterApplications.length / ROSTER_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const rosterPage = rosterApplications.slice((page - 1) * ROSTER_PAGE_SIZE, page * ROSTER_PAGE_SIZE);
  // Follow the first matching stage until the reviewer explicitly picks one.
  const resolvedStage: BoardStage = stage
    ?? PIPELINE_STATUSES.find((status) => !DECIDED_PIPELINE_STATUSES.has(status) && searchResults.some((application) => application.status === status))
    ?? "SUBMITTED";
  const visibleIds = new Set((view === "ALL" ? rosterPage : searchResults.filter((application) => {
    if (DECIDED_PIPELINE_STATUSES.has(application.status)) return showDecided;
    if (resolvedStage !== "ALL" && resolvedStage !== application.status) return false;
    const term = (columnQueries[application.status] ?? "").trim().toLowerCase();
    return !term || matchesApplicant(application, term);
  })).map((application) => application.id));
  const selectedApplications = boardApplications.filter((application) => selectedIds.has(application.id));
  const hiddenSelectedCount = selectedApplications.filter((application) => !visibleIds.has(application.id)).length;
  const eligibleMatches = (view === "ALL" ? rosterApplications : boardApplications.filter((application) => visibleIds.has(application.id)))
    .filter((application) => canSelectForAdvancement(application.status));
  const selectEligibleLabel = view === "ALL" && pageCount > 1 ? "Select all eligible matches" : `Select eligible (${eligibleMatches.length})`;

  function selectEligibleMatches() {
    setSelectedIds((current) => new Set([...current, ...eligibleMatches.map((application) => application.id)]));
    setAdvanceReview(null);
  }

  function reviewAdvancement(ids: ReadonlySet<string>, trigger: HTMLButtonElement) {
    advanceTriggerRef.current = trigger;
    setAdvanceReview(snapshotAdvancement(boardApplications, ids, visibleIds));
    setAdvanceNotice(null);
  }

  function cancelAdvancement() {
    setAdvanceReview(null);
    window.requestAnimationFrame(() => {
      const trigger = advanceTriggerRef.current;
      if (trigger?.isConnected) trigger.focus();
      else rosterRef.current?.focus();
    });
  }

  const decidedCount = searchResults.filter((application) => DECIDED_PIPELINE_STATUSES.has(application.status)).length;
  const draggingApplication = draggingApplicationId
    ? boardApplications.find((application) => application.id === draggingApplicationId) ?? null
    : null;
  const legalDropStatuses = draggingApplication
    ? new Set(kanbanDropStatuses(draggingApplication.status, canAdvance))
    : null;
  const returnTo = useMemo(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    if (view !== "ALL") params.set("view", view);
    if (statusFilter !== "ALL") params.set("filter", statusFilter);
    if (resumeFilter !== "ALL") params.set("resume", resumeFilter);
    if (sort !== "NAME") params.set("sort", sort);
    if (showDecided) params.set("decided", "1");
    if (view === "PIPELINE") params.set("stage", resolvedStage);
    if (view === "ALL" && !showSelected && page > 1) params.set("page", String(page));
    const serialized = params.toString();
    return withWorkspaceCycle(serialized ? `/admin?${serialized}` : "/admin", cycleId);
  }, [cycleId, page, query, resolvedStage, resumeFilter, showDecided, showSelected, sort, statusFilter, view]);

  function queueHref(filter?: string) {
    const params = new URLSearchParams({ cycleId });
    if (filter) params.set("filter", filter);
    return `${pathname}?${params}#applicants`;
  }
  const currentQueue = view === "ALL" && !showSelected && !query.trim() ? activeQueue(statusFilter, resumeFilter) : null;

  const search = (
    <label className="applicant-search">
      <span className="sr-only">{blind ? "Search applicant codes" : "Search applicants by name, contact, or major"}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15 15 5 5" strokeLinecap="round" />
      </svg>
      <input type="search" ref={searchRef} value={query} autoComplete="off"
        onChange={(event) => { setQuery(event.target.value); setShowSelected(false); setRequestedPage(1); }}
        placeholder={blind ? "Applicant code" : "Name, email, major"}
        className="field-control w-full" />
    </label>
  );
  const bulk = canAdvance && selectedApplications.length === 0 && eligibleMatches.length > 0
    ? <button type="button" disabled={advancePending} className="applicant-text-action applicant-select-matches" onClick={selectEligibleMatches}>{selectEligibleLabel}</button>
    : null;

  return (
    <section ref={rosterRef} id="applicants" className="applicant-workbench" aria-labelledby="applicants-title" tabIndex={-1} data-view={view} data-blind={blind || undefined}>
      {unconfirmedMove && <div role="alert" className="message-warning">
        <p>{unconfirmedMove}</p>
        <button type="button" className="button-secondary text-sm" onClick={() => window.location.reload()}>Reload roster</button>
      </div>}
      <div className="applicant-workbench-heading">
        <h2 id="applicants-title" className={view === "ALL" ? "sr-only" : undefined}>{blind ? "Panel review" : "Applicants"}</h2>
        {view === "ALL" && <ReviewQueues applications={boardApplications} current={currentQueue} hrefFor={queueHref} onPick={chooseQueue} blind={blind} />}
        <div className="applicant-view-switch">
          <SegmentedControl name="Applicant view" value={view}
            onChange={(value) => { setView(value === "PIPELINE" ? "PIPELINE" : "ALL"); setAdvanceReview(null); }}
            options={[
              { value: "ALL", label: <><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.6"><path d="M1 3h2m2 0h10 M1 8h2m2 0h10 M1 13h2m2 0h10" /></svg>List</> },
              { value: "PIPELINE", label: <><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.6" fill="none"><path d="M1 2h3v9H1z M7 2h3v12H7z M13 2h2v6h-2z" /></svg>By stage</> },
            ]} />
        </div>
      </div>
      {blind && <p className="panel-privacy">Applicant codes replace names for panel review.</p>}
      {view === "PIPELINE" && <div className="applicant-list-actions">{search}{bulk}</div>}

      {advanceNotice && (
        <p ref={advanceResultRef} tabIndex={-1} role={advanceNotice.kind === "error" ? "alert" : "status"} className={`mt-3 rounded-xl px-4 py-3 text-sm ${advanceNotice.kind === "error" ? "bg-danger-wash text-danger" : "bg-success-wash text-success"}`}>
          {advanceNotice.message}
        </p>
      )}

      {view === "ALL" ? (
        <div key="all-applicants" className="panel-seat">
          <ApplicantRoster
            blind={blind}
            search={search}
            bulk={bulk}
            applications={rosterPage}
            total={boardApplications.length}
            matchCount={rosterApplications.length}
            page={page}
            pageCount={pageCount}
            onPageChange={setRequestedPage}
            canAdvance={canAdvance}
            cycleId={cycleId}
            statusFilter={statusFilter}
            resumeFilter={resumeFilter}
            sort={sort}
            onStatusFilterChange={(value) => { setStatusFilter(value); setShowSelected(false); setRequestedPage(1); }}
            onResumeFilterChange={(value) => { setResumeFilter(value); setShowSelected(false); setRequestedPage(1); }}
            onSortChange={(value) => { setSort(value); setRequestedPage(1); }}
            hasFilters={!showSelected && Boolean(query.trim() || statusFilter !== "ALL" || resumeFilter !== "ALL")}
            onClearFilters={() => {
              setQuery("");
              setStatusFilter("ALL");
              setResumeFilter("ALL");
              setShowSelected(false);
              setRequestedPage(1);
              searchRef.current?.focus();
            }}
            selectedIds={selectedIds}
            onToggleSelected={toggleSelected}
            selectionPending={advancePending}
            returnTo={returnTo}
          />
        </div>
      ) : (
        <div key="pipeline" className="panel-seat">
          {moveNotice && (
            <p
              role={moveNotice.kind === "error" ? "alert" : "status"}
              aria-live={moveNotice.kind === "error" ? "assertive" : "polite"}
              className={`mt-3 rounded-xl px-4 py-3 text-sm ${moveNotice.kind === "error" ? "bg-danger-wash text-danger" : "bg-success-wash text-success"}`}
            >
              {moveNotice.message}
            </p>
          )}
          <PipelineStageColumns
            blind={blind}
            stage={resolvedStage}
            onStageChange={setStage}
            searchResults={searchResults}
            query={query}
            columnQueries={columnQueries}
            onColumnQuery={(status, value) => setColumnQueries((current) => ({ ...current, [status]: value }))}
            dragging={Boolean(draggingApplication)}
            legalDropStatuses={legalDropStatuses}
            canAdvance={canAdvance}
            canOperate={canOperate}
            advancePending={advancePending}
            reviewAdvancement={reviewAdvancement}
            movingIds={movingIds}
            cycleId={cycleId}
            returnTo={returnTo}
            rememberDragHandle={rememberDragHandle}
            onDragStart={startDragging}
            onDragEnd={finishDragging}
          />
          {decidedCount > 0 && <div className="pipeline-decided rounded-lg bg-paper p-4 inset-ring inset-ring-line">
            <button type="button" onClick={() => setShowDecided((value) => !value)} aria-expanded={showDecided} aria-controls={showDecided ? "decided-pipeline" : undefined} className="flex min-h-11 w-full items-center justify-between gap-4 text-left">
              <span className="text-sm font-semibold text-muted">Decided or withdrawn · {decidedCount}</span>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-mecg-blue">
                {showDecided ? "Hide" : "Show"}
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className={`disclosure-chevron ${showDecided ? "rotate-180" : ""}`} aria-hidden="true">
                  <path d="M5 8l5 5 5-5" />
                </svg>
              </span>
            </button>
            {!showDecided ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {DECIDED_STATUSES.map((status) => (
                  <StatusPill key={status} tone="neutral">
                    {applicationStatusLabel(status)} · {searchResults.filter((application) => application.status === status).length}
                  </StatusPill>
                ))}
              </div>
            ) : (
              <div id="decided-pipeline" className="panel-seat pipeline-decided-list mt-4 grid gap-5">
                {DECIDED_STATUSES.map((status) => {
                  const column = searchResults.filter((application) => application.status === status);
                  return (
                    <div key={status}>
                      <p className="text-sm font-semibold text-muted">
                        {applicationStatusLabel(status)} · {column.length}
                      </p>
                      <div className="mt-2 flex flex-col gap-2">
                        {column.map((application) => (
                          <div key={application.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs inset-ring inset-ring-line">
                            <Link href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)} className="inline-flex min-h-10 items-center font-semibold text-mecg-navy hover:underline">
                              {application.name}
                            </Link>
                            {canOperate && (
                              <PipelineStatusForm
                                applicationId={application.id}
                                cycleId={cycleId}
                                status={application.status}
                                controlId={`decided-${application.id}`}
                                canAdvance={canAdvance}
                              />
                            )}
                          </div>
                        ))}
                        {!column.length && <p className="text-xs text-muted">None</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>}
        </div>
      )}
      {canAdvance && (advanceReview || selectedApplications.length > 0 || advanceNotice?.kind === "error") && (
        <div className="applicant-bulk-actions rounded-xl bg-mecg-navy p-4 text-white">
          <div hidden={Boolean(advanceReview)}>
            <div className="applicant-bulk-row">
              <p className="text-sm" aria-live="polite"><span className="font-semibold">{selectedApplications.length} selected</span>{hiddenSelectedCount > 0 && <> · {hiddenSelectedCount} hidden</>}</p>
              <button type="button" disabled={advancePending || !selectedApplications.length} className="button-light text-sm" onClick={(event) => reviewAdvancement(selectedIds, event.currentTarget)}>Review advancement</button>
            </div>
            <div className="applicant-bulk-secondary">
              <button type="button" disabled={advancePending || !eligibleMatches.length} onClick={selectEligibleMatches}>{selectEligibleLabel}</button>
              <button type="button" disabled={advancePending || !selectedApplications.length} aria-pressed={showSelected && view === "ALL"} onClick={() => { setView("ALL"); setShowSelected((current) => view !== "ALL" || !current); setRequestedPage(1); }}>{showSelected && view === "ALL" ? "Show filtered applicants" : "Show selected"}</button>
              <button type="button" disabled={advancePending || !selectedIds.size} onClick={() => { setSelectedIds(new Set()); setAdvanceReview(null); setShowSelected(false); }}>Clear selection</button>
            </div>
            {showSelected && view === "ALL" && <p className="mt-2 text-sm text-white/70">Showing the selected cohort across all search, status, and resume filters.</p>}
          </div>
          {advanceReview && (
            <div ref={advanceReviewRef} tabIndex={-1} role="region" aria-label="Review advancement to Speed Dating">
              <h3 className="text-base font-semibold">Advance {advanceReview.length} {advanceReview.length === 1 ? "applicant" : "applicants"} to Speed Dating</h3>
              <p className="mt-2 text-sm text-white/70">{advanceReview.length * 2} evaluator assignments required. The whole cohort stops if any applicant cannot be staffed. No partial changes are saved.</p>
              <p className="mt-2 text-sm text-white/70">This review keeps the applicants listed below fixed. Hidden labels reflect the view when review opened.</p>
              <ul className="mt-3 max-h-64 overflow-y-auto text-sm wrap-anywhere" aria-label="Applicants in this advancement">
                {advanceReview.map((application) => <li key={application.id} className="flex flex-wrap justify-between gap-2 border-t border-white/12 py-2"><Link className="inline-flex min-h-11 items-center underline" href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)}>{application.name}</Link>{application.hidden && <span className="self-center text-white/70">Hidden by current view at review</span>}</li>)}
              </ul>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" className="button-ghost-light text-sm" disabled={advancePending} onClick={cancelAdvancement}>Cancel</button>
                <button type="button" className="button-light text-sm" disabled={advancePending || !advanceReview.length} onClick={() => void advanceToSpeedDating(advanceReview.map((application) => application.id))}>{advancePending ? "Advancing…" : `Confirm ${advanceReview.length} ${advanceReview.length === 1 ? "applicant" : "applicants"} to Speed Dating`}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function PipelineBoard(props: { applications: PipelineApplication[]; canOperate: boolean; canAdvance: boolean; cycleId: string; blind?: boolean }) {
  return (
    <Suspense fallback={<p role="status">Loading applicants…</p>}>
      <PipelineBoardInner key={props.cycleId} {...props} />
    </Suspense>
  );
}
