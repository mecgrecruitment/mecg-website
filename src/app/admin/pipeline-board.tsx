"use client";

import "./recruitment-room.css";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/workspace-link";
import NextLink from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { advancementReceipt, canSelectForAdvancement, snapshotAdvancement } from "./pipeline-selection";
import PipelineStatusForm from "./pipeline-status-form";
import { matchesApplicant } from "./recruitment-roster-search";
import {
  canMoveApplication,
  kanbanDropStatuses,
  moveApplicationInBoard,
  moveApplicationRequest,
} from "./pipeline-kanban";
import StatusPill from "@/components/status-pill";
import SegmentedControl from "@/components/segmented-control";
import { initials } from "@/lib/initials";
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
type StatusFilter = "ALL" | PipelineStatus;
type RosterSort = "NAME" | "MAJOR" | "NEWEST" | "OLDEST";

function rosterLocation(params: Pick<URLSearchParams, "get">): { view: ApplicantView; query: string; statusFilter: StatusFilter; resumeFilter: ResumeFilter; sort: RosterSort; showDecided: boolean; page: number } {
  const filter = params.get("filter");
  const resume = params.get("resume");
  const order = params.get("sort");
  const page = Number(params.get("page"));
  return {
    view: params.get("view") === "PIPELINE" ? "PIPELINE" : "ALL",
    query: params.get("query") ?? "",
    statusFilter: filter && isPipelineStatus(filter) ? filter : "ALL",
    resumeFilter: resume === "ON_FILE" || resume === "MISSING" ? resume : filter === "MISSING_RESUME" ? "MISSING" : "ALL",
    sort: order === "MAJOR" || order === "NEWEST" || order === "OLDEST" ? order : "NAME",
    showDecided: params.get("decided") === "1",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

const ROSTER_PAGE_SIZE = 30;
const majorCollator = new Intl.Collator(undefined, { sensitivity: "base" });
const DECIDED_STATUSES = PIPELINE_STATUSES.filter((status) => DECIDED_PIPELINE_STATUSES.has(status));

function ApplicantRoster({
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
  return (
    <div>
      <div className="applicant-roster-toolbar">
        <div className="applicant-roster-filters">
          <label className="text-xs font-medium text-muted">
            <span className="mb-1 block">Status</span>
            <select
              value={statusFilter}
              onChange={(event) => {
                const value = event.target.value;
                onStatusFilterChange(isPipelineStatus(value) ? value : "ALL");
              }}
              className="select-control text-sm"
            >
              <option value="ALL">All statuses</option>
              {PIPELINE_STATUSES.map((status) => (
                <option key={status} value={status}>{applicationStatusLabel(status)}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-muted">
            <span className="mb-1 block">Resume</span>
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
          </label>
          <label className="text-xs font-medium text-muted">
            <span className="mb-1 block">Sort</span>
            <select
              value={sort}
              onChange={(event) => {
                const value = event.target.value;
                onSortChange(value === "MAJOR" || value === "NEWEST" || value === "OLDEST" ? value : "NAME");
              }}
              className="select-control text-sm"
            >
              <option value="NAME">Name (A-Z)</option>
              <option value="MAJOR">Major (A-Z)</option>
              <option value="NEWEST">Date applied (newest)</option>
              <option value="OLDEST">Date applied (oldest)</option>
            </select>
          </label>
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
            <span className="applicant-identity">Applicant</span>
            <span className="applicant-stage">Stage and submission date</span>
            <span className="applicant-resume">Resume</span>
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
                  <span className="applicant-initials" aria-hidden="true">
                    {initials(application.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-mecg-navy">{application.name}</p>
                    <p className="applicant-contact mt-0.5 text-xs text-muted">{[application.contact, canonicalMajor(application.major)].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <div className="applicant-stage">
                  <StatusPill tone={application.status === "FINAL_REVIEW" ? "orange" : "neutral"}>{applicationStatusLabel(application.status)}</StatusPill>
                  <p className="mt-1 text-xs text-muted">
                    Submitted <time dateTime={application.submittedAt}>{application.submittedLabel}</time>
                  </p>
                </div>
                <p className={`applicant-resume text-xs font-medium ${application.hasResume ? "text-muted" : "text-mecg-orange-ink"}`}>
                  {application.hasResume ? "Resume on file" : "Missing resume"}
                </p>
                <NextLink href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)} prefetch={false} aria-label={`Open file for ${application.name}`} className="applicant-open">
                  Open file <span aria-hidden="true">→</span>
                </NextLink>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-semibold text-mecg-navy">
            {total === 0 ? "No submitted applicants in this cycle yet." : "No applicants match these filters."}
          </p>
          {total > 0 && <button type="button" className="applicant-text-action" onClick={onClearFilters}>Clear filters</button>}
        </div>
      )}
    </div>
  );
}

function PipelineBoardInner({
  applications,
  canOperate,
  canAdvance,
  cycleId,
  referralCount,
}: {
  applications: PipelineApplication[];
  canOperate: boolean;
  canAdvance: boolean;
  cycleId: string;
  referralCount: number;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const location = rosterLocation(searchParams);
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

  useEffect(() => {
    // An explicit attention click also resets local filters when its URL is
    // already current. Scope this to the same page/cohort and leave selection
    // and in-flight mutation state intact.
    const openQueue = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
      const link = event.target.closest("a[data-roster-queue]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.searchParams.get("cycleId") !== cycleId) return;
      event.preventDefault();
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
      setShowSelected(false);
      setAdvanceReview(null);
      rosterRef.current?.focus({ preventScroll: true });
      rosterRef.current?.scrollIntoView({ block: "start" });
    };
    document.addEventListener("click", openQueue);
    return () => document.removeEventListener("click", openQueue);
  }, [cycleId]);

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
    setShowSelected(false);
    setAdvanceReview(null);
  }

  if (applicationSource !== applications) {
    setApplicationSource(applications);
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
    if (!application || movingIds.has(application.id) || !canMoveApplication(application.status, destinationStatus, canAdvance)) return;

    const previousStatus = application.status;
    setMoveNotice(null);
    setPendingMoveTargets((current) => new Map(current).set(application.id, destinationStatus));
    setMovingIds((current) => new Set(current).add(application.id));
    setBoardApplications((current) => moveApplicationInBoard(current, application.id, destinationStatus));

    try {
      const response = await authorizedFetch("/api/admin/rush", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(moveApplicationRequest(cycleId, application.id, destinationStatus)),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not update status");

      setMoveNotice({
        kind: "success",
        message: destinationStatus === "INVITED"
          ? `${application.name} moved to Speed Dating and staffed with 2 evaluators.`
          : `${application.name} moved to ${applicationStatusLabel(destinationStatus)}.`,
      });
      router.refresh();
    } catch (error) {
      setBoardApplications((current) => current.map((candidate) =>
        candidate.id === application.id && candidate.status === destinationStatus
          ? { ...candidate, status: previousStatus }
          : candidate,
      ));
      setMoveNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not update status. Check your connection and try again.",
      });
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
      if (statusFilter !== "ALL" && application.status !== statusFilter) return false;
      if (resumeFilter === "ON_FILE" && !application.hasResume) return false;
      if (resumeFilter === "MISSING" && application.hasResume) return false;
      return !term || matchesApplicant(application, term);
    });
  }, [query, resumeFilter, selectedIds, showSelected, sortedApplications, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(rosterApplications.length / ROSTER_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const rosterPage = rosterApplications.slice((page - 1) * ROSTER_PAGE_SIZE, page * ROSTER_PAGE_SIZE);
  const visibleIds = new Set((view === "ALL" ? rosterPage : searchResults.filter((application) => {
    if (DECIDED_PIPELINE_STATUSES.has(application.status)) return showDecided;
    const term = (columnQueries[application.status] ?? "").trim().toLowerCase();
    return !term || matchesApplicant(application, term);
  })).map((application) => application.id));
  const selectedApplications = boardApplications.filter((application) => selectedIds.has(application.id));
  const hiddenSelectedCount = selectedApplications.filter((application) => !visibleIds.has(application.id)).length;
  const eligibleMatches = (view === "ALL" ? rosterApplications : boardApplications.filter((application) => visibleIds.has(application.id)))
    .filter((application) => canSelectForAdvancement(application.status));
  const selectEligibleLabel = view === "ALL" && pageCount > 1 ? "Select all eligible matches" : "Select eligible shown";

  function selectEligibleMatches() {
    setSelectedIds((current) => new Set([...current, ...eligibleMatches.map((application) => application.id)]));
    setAdvanceReview(null);
  }

  function reviewAdvancement(ids: ReadonlySet<string>) {
    setAdvanceReview(snapshotAdvancement(boardApplications, ids, visibleIds));
    setAdvanceNotice(null);
  }

  const decidedCount = boardApplications.filter((application) => DECIDED_PIPELINE_STATUSES.has(application.status)).length;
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
    if (view === "ALL" && !showSelected && page > 1) params.set("page", String(page));
    const serialized = params.toString();
    return withWorkspaceCycle(serialized ? `/admin?${serialized}` : "/admin", cycleId);
  }, [cycleId, page, query, resumeFilter, showDecided, showSelected, sort, statusFilter, view]);

  return (
    <section ref={rosterRef} id="applicants" className="applicant-workbench" aria-labelledby="applicants-title" tabIndex={-1}>
      <div className="applicant-workbench-heading">
        <div>
          <h2 id="applicants-title">Applicants</h2>
          <p className="text-sm text-muted">{boardApplications.length} submitted</p>
        </div>
        <label className="applicant-search">
          <span className="sr-only">Search applicants by name or contact</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="5.75" />
            <path d="m15 15 4 4" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            ref={searchRef}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setShowSelected(false); setRequestedPage(1); }}
            placeholder="Search name or contact…"
            className="field-control min-h-11 w-full text-sm"
          />
        </label>
      </div>

      <div className="applicant-list-actions">
        <div className="applicant-view-switch">
          <SegmentedControl
            name="Applicant view"
            value={view}
            onChange={(value) => setView(value === "PIPELINE" ? "PIPELINE" : "ALL")}
            options={[
              { value: "ALL", label: "All applicants" },
              { value: "PIPELINE", label: "By stage" },
            ]}
          />
        </div>
        {canOperate && (
          <Link href={withWorkspaceCycle("/admin/referrals", cycleId)} className="applicant-text-action">
            Referrals · {referralCount}
          </Link>
        )}
        {canAdvance && selectedApplications.length === 0 && <button type="button" disabled={advancePending || !eligibleMatches.length} className="applicant-text-action applicant-select-matches" onClick={selectEligibleMatches}>{selectEligibleLabel}</button>}
      </div>

      {canAdvance && (selectedApplications.length > 0 || advanceNotice?.kind === "error") && (
        <div className="applicant-bulk-actions mt-3 rounded-xl bg-mecg-navy p-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm" aria-live="polite"><span className="font-semibold">{selectedApplications.length} selected</span> · {hiddenSelectedCount} hidden</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={advancePending || !eligibleMatches.length} className="button-ghost-light text-sm" onClick={selectEligibleMatches}>{selectEligibleLabel}</button>
              <button type="button" disabled={advancePending || !selectedApplications.length} aria-pressed={showSelected && view === "ALL"} className="button-ghost-light text-sm" onClick={() => { setView("ALL"); setShowSelected((current) => view !== "ALL" || !current); setRequestedPage(1); }}>{showSelected && view === "ALL" ? "Show filtered applicants" : "Show selected"}</button>
              <button type="button" disabled={advancePending || !selectedIds.size} className="button-ghost-light text-sm" onClick={() => { setSelectedIds(new Set()); setAdvanceReview(null); setShowSelected(false); }}>Clear selection</button>
              <button ref={advanceTriggerRef} type="button" disabled={advancePending || !selectedApplications.length} className="button-light text-sm" onClick={() => reviewAdvancement(selectedIds)}>Review advancement</button>
            </div>
          </div>
          {showSelected && view === "ALL" && <p className="mt-2 text-sm text-white/70">Showing the selected cohort across all search, status, and resume filters.</p>}
          {advanceReview && (
            <div ref={advanceReviewRef} tabIndex={-1} className="mt-4 border-t border-white/15 pt-4" role="region" aria-label="Review advancement to Speed Dating">
              <h3 className="text-base font-semibold">Advance {advanceReview.length} applicants to Speed Dating</h3>
              <p className="mt-2 text-sm text-white/70">{advanceReview.length * 2} evaluator assignments required. The whole cohort stops if any applicant cannot be staffed. No partial changes are saved.</p>
              <p className="mt-2 text-sm text-white/70">This review keeps the applicants listed below fixed. Hidden labels reflect the view when review opened.</p>
              <ul className="mt-3 max-h-64 overflow-y-auto text-sm" aria-label="Applicants in this advancement">
                {advanceReview.map((application) => <li key={application.id} className="flex flex-wrap justify-between gap-2 border-t border-white/12 py-2"><Link className="inline-flex min-h-11 items-center underline" href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)}>{application.name}</Link>{application.hidden && <span className="self-center text-white/70">Hidden by current view at review</span>}</li>)}
              </ul>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" className="button-ghost-light text-sm" disabled={advancePending} onClick={() => { setAdvanceReview(null); window.requestAnimationFrame(() => advanceTriggerRef.current?.focus()); }}>Cancel</button>
                <button type="button" className="button-light text-sm" disabled={advancePending || !advanceReview.length} onClick={() => void advanceToSpeedDating(advanceReview.map((application) => application.id))}>{advancePending ? "Advancing…" : `Confirm ${advanceReview.length} applicants to Speed Dating`}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {advanceNotice && (
        <p ref={advanceResultRef} tabIndex={-1} role={advanceNotice.kind === "error" ? "alert" : "status"} className={`mt-3 rounded-xl px-4 py-3 text-sm ${advanceNotice.kind === "error" ? "bg-danger-wash text-danger" : "bg-success-wash text-success"}`}>
          {advanceNotice.message}
        </p>
      )}

      {view === "ALL" ? (
        <div key="all-applicants" className="panel-seat">
          <ApplicantRoster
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
          <div className="mt-4 rounded-xl bg-wash p-4">
            <button type="button" onClick={() => setShowDecided((value) => !value)} aria-expanded={showDecided} aria-controls="decided-pipeline" className="flex min-h-11 w-full items-center justify-between gap-4 text-left">
              <span className="text-sm font-semibold text-muted">Decided · {decidedCount}</span>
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
                    {applicationStatusLabel(status)} · {boardApplications.filter((application) => application.status === status).length}
                  </StatusPill>
                ))}
              </div>
            ) : (
              <div id="decided-pipeline" className="panel-seat mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          </div>
        </div>
      )}
    </section>
  );
}

export default function PipelineBoard(props: { applications: PipelineApplication[]; canOperate: boolean; canAdvance: boolean; cycleId: string; referralCount: number }) {
  return (
    <Suspense fallback={null}>
      <PipelineBoardInner {...props} />
    </Suspense>
  );
}
