"use client";

import "./recruitment-room.css";

import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/components/workspace-link";
import NextLink from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { advancementReceipt, canSelectForAdvancement, snapshotAdvancement } from "./pipeline-selection";
import { matchesApplicant } from "./recruitment-roster-search";
import {
  canMoveApplication,
  applicationDestinations,
  moveApplicationInBoard,
  moveApplicationRequest,
} from "./pipeline-kanban";
import StatusPill from "@/components/status-pill";
import SegmentedControl from "@/components/segmented-control";
import DataTable, { focusDataTableRow, type DataTableColumn, type DataTableRow } from "@/components/workspace/data-table";
import BulkActionBar from "@/components/workspace/bulk-action-bar";
import EmptyState from "@/components/workspace/empty-state";
import StatusChip from "@/components/workspace/status-chip";
import { togglePage, type TableSort } from "@/components/workspace/table-logic";
import ApplicantInspector from "./applicant-inspector";
import { formatRosterSort, parseRosterSort, sortRoster, toRosterSort, type RosterSort } from "./roster-sort";
import RosterSavedViews, { type RosterFilters } from "./roster-saved-views";
import type { EvaluationCounts } from "./roster-facts";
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
import { RequestTimeoutError } from "@/lib/client-fetch";
import { postCommand } from "@/lib/command-client";
import type { TransitionRow } from "@/lib/transitions";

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
  /** Submitted/total evaluations. Only loaded for viewers who may see scores. */
  evaluations?: EvaluationCounts | null;
  /** True when the applicant declared an access need. The text stays in the dossier. */
  hasAccessibilityRequest?: boolean;
};

type ApplicantView = "ALL" | "PIPELINE";
type ResumeFilter = RosterFilters["resumeFilter"];
type StatusFilter = RosterFilters["statusFilter"];
function rosterLocation(params: Pick<URLSearchParams, "get">): { view: ApplicantView; query: string; statusFilter: StatusFilter; resumeFilter: ResumeFilter; sort: RosterSort; showDecided: boolean; page: number } {
  const filter = params.get("filter");
  const resume = params.get("resume");
  const page = Number(params.get("page"));
  return {
    view: params.get("view") === "PIPELINE" ? "PIPELINE" : "ALL",
    query: params.get("query") ?? "",
    statusFilter: filter && isPipelineStatus(filter) ? filter : "ALL",
    resumeFilter: resume === "ON_FILE" || resume === "MISSING" ? resume : filter === "MISSING_RESUME" ? "MISSING" : "ALL",
    sort: parseRosterSort(params.get("sort")),
    showDecided: params.get("decided") === "1",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

const ROSTER_PAGE_SIZE = 30;
const DECIDED_STATUSES = PIPELINE_STATUSES.filter((status) => DECIDED_PIPELINE_STATUSES.has(status));

const SORT_OPTIONS: { value: string; label: string; sort: RosterSort; needsEvaluations?: boolean }[] = [
  { value: "NAME", label: "Name (A-Z)", sort: { key: "name", dir: "asc" } },
  { value: "-name", label: "Name (Z-A)", sort: { key: "name", dir: "desc" } },
  { value: "MAJOR", label: "Major (A-Z)", sort: { key: "major", dir: "asc" } },
  { value: "stage", label: "Stage (earliest first)", sort: { key: "stage", dir: "asc" } },
  { value: "-stage", label: "Stage (latest first)", sort: { key: "stage", dir: "desc" } },
  { value: "NEWEST", label: "Date applied (newest)", sort: { key: "submitted", dir: "desc" } },
  { value: "OLDEST", label: "Date applied (oldest)", sort: { key: "submitted", dir: "asc" } },
  { value: "-evals", label: "Evaluations (most)", sort: { key: "evals", dir: "desc" }, needsEvaluations: true },
  { value: "evals", label: "Evaluations (fewest)", sort: { key: "evals", dir: "asc" }, needsEvaluations: true },
];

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
  onTogglePage,
  selectionPending,
  returnTo,
  blind,
  showEvaluations,
  inspectedId,
  onInspect,
  savedViews,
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
  onTogglePage: (ids: string[]) => void;
  selectionPending: boolean;
  returnTo: string;
  blind: boolean;
  showEvaluations: boolean;
  inspectedId: string | null;
  onInspect: (applicationId: string) => void;
  savedViews: ReactNode;
}) {
  const columns: DataTableColumn[] = [
    { key: "name", header: "Applicant", sortable: true, primary: true },
    { key: "stage", header: "Stage", sortable: true, secondary: true },
    { key: "submitted", header: "Submitted", sortable: true, firstSort: "desc", secondary: true },
    ...(showEvaluations ? [{ key: "evals", header: "Evaluations", sortable: true, firstSort: "desc" as const, tertiary: true }] : []),
    ...(blind ? [] : [{ key: "resume", header: "Resume", tertiary: true }]),
    { key: "open", header: "Open file", hideHeader: true, align: "end" as const },
  ];
  const rows: DataTableRow[] = applications.map((application) => {
    const dossierHref = withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId);
    const contactLine = [blind ? "" : application.contact, canonicalMajor(application.major)].filter(Boolean).join(" · ");
    const evaluations = application.evaluations;
    return {
      id: application.id,
      label: application.name,
      selectable: canAdvance && canSelectForAdvancement(application.status),
      cells: {
        name: (
          <div className="applicant-identity">
            <span className="applicant-initials" aria-hidden="true">{initials(application.name)}</span>
            <div className="min-w-0">
              <p className="font-semibold text-mecg-navy">{application.name}</p>
              {contactLine && <p className="applicant-contact mt-0.5 text-xs text-muted">{contactLine}</p>}
              <div className="ws-narrow-only mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <StatusChip value={application.status} />
                <span className="text-xs text-muted">Submitted <time dateTime={application.submittedAt}>{application.submittedLabel}</time></span>
              </div>
              {!blind && !application.hasResume && <div className="ws-below-wide mt-1"><StatusChip kind="resume" value="MISSING" /></div>}
            </div>
          </div>
        ),
        stage: <StatusChip value={application.status} />,
        submitted: <time dateTime={application.submittedAt} className="tabular text-xs text-muted">{application.submittedLabel}</time>,
        evals: <span className="tabular text-xs text-muted">{evaluations ? `${evaluations.submitted}/${evaluations.total}` : "—"}</span>,
        resume: <StatusChip kind="resume" value={application.hasResume ? "ON_FILE" : "MISSING"} />,
        open: (
          <NextLink href={dossierHref} prefetch={false} aria-label={`Open file for ${application.name}`} className="applicant-open">
            Open file <span aria-hidden="true">→</span>
          </NextLink>
        ),
      },
    };
  });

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
          {!blind && (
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
          )}
          <label className="text-xs font-medium text-muted">
            <span className="mb-1 block">Sort</span>
            <select
              value={SORT_OPTIONS.find((option) => option.sort.key === sort.key && option.sort.dir === sort.dir)?.value ?? "NAME"}
              onChange={(event) => {
                const option = SORT_OPTIONS.find((candidate) => candidate.value === event.target.value);
                if (option) onSortChange(option.sort);
              }}
              className="select-control text-sm"
            >
              {SORT_OPTIONS.filter((option) => showEvaluations || !option.needsEvaluations).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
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

      {savedViews}
      <DataTable
        caption="All applicants"
        columns={columns}
        rows={rows}
        sort={sort}
        onSortChange={(next: TableSort) => onSortChange(toRosterSort(next))}
        selection={canAdvance ? { selected: selectedIds, onToggle: onToggleSelected, onTogglePage, disabled: selectionPending } : undefined}
        activeId={inspectedId}
        onOpen={onInspect}
        followFocus={inspectedId !== null}
        empty={
          <EmptyState
            title={total === 0 ? "No submitted applicants in this cycle yet." : "No applicants match these filters."}
            action={total > 0 ? <button type="button" className="applicant-text-action" onClick={onClearFilters}>Clear filters</button> : undefined}
          >
            {total === 0 ? "Applications appear here as soon as they are submitted." : "Widen the search or clear a filter to see the rest of the cohort."}
          </EmptyState>
        }
      />
    </div>
  );
}

type PipelineBoardProps = {
  applications: PipelineApplication[];
  canOperate: boolean;
  canAdvance: boolean;
  transitionHints: readonly TransitionRow[] | null;
  cycleId: string;
  referralCount: number;
  viewerId: string;
  /** Panel-only viewers: names are already codes; hide contact, resume and access details. */
  blind?: boolean;
  /** Viewer may read scores (Hash panel). Gates evaluation counts everywhere in the roster. */
  showEvaluations?: boolean;
};

function PipelineBoardInner({
  applications, canOperate, canAdvance, transitionHints, cycleId, referralCount, viewerId,
  blind = false, showEvaluations = false,
}: PipelineBoardProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const location = rosterLocation(searchParams);
  // Sort and inspect are written to the URL by this component itself, so they are
  // tracked apart from the filter location: changing them must not clear the
  // selection review or "show selected" the way a new queue does.
  const locationKey = JSON.stringify({ ...location, sort: null });
  const urlSort = searchParams.get("sort");
  const urlInspect = searchParams.get("inspect");
  const [lastLocationKey, setLastLocationKey] = useState(locationKey);
  const [lastUrlSort, setLastUrlSort] = useState(urlSort);
  const [lastUrlInspect, setLastUrlInspect] = useState(urlInspect);
  const [inspectedId, setInspectedId] = useState<string | null>(urlInspect);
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
    setRequestedPage(location.page);
    setShowDecided(location.showDecided);
    setShowSelected(false);
    setAdvanceReview(null);
  }
  if (lastUrlSort !== urlSort) {
    setLastUrlSort(urlSort);
    setSort(parseRosterSort(urlSort));
  }
  if (lastUrlInspect !== urlInspect) {
    setLastUrlInspect(urlInspect);
    setInspectedId(urlInspect);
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
    if (!application || movingIds.has(application.id)
      || !canMoveApplication(transitionHints, application.status, destinationStatus, canAdvance)) return;

    const previousStatus = application.status;
    setMoveNotice(null);
    setPendingMoveTargets((current) => new Map(current).set(application.id, destinationStatus));
    setMovingIds((current) => new Set(current).add(application.id));
    setBoardApplications((current) => moveApplicationInBoard(current, application.id, destinationStatus));

    try {
      const move = moveApplicationRequest(cycleId, application.id, destinationStatus);
      const { response, body } = await postCommand(move.command, move.payload);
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
      const { response, body } = await postCommand("application.advance_speed_dating", { cycleId, applicationIds: ids }, { timeoutMs: 15_000 });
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

  const sortedApplications = useMemo(() => sortRoster(boardApplications, sort), [boardApplications, sort]);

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

  function toggleVisiblePage(ids: string[]) {
    if (advancePending) return;
    setSelectedIds((current) => togglePage(current, ids));
    setAdvanceReview(null);
    setAdvanceNotice(null);
  }

  function writeUrl(patch: Record<string, string | null>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function changeSort(next: RosterSort) {
    setSort(next);
    setRequestedPage(1);
    writeUrl({ sort: formatRosterSort(next) });
  }

  function applySavedView(filters: RosterFilters) {
    setQuery("");
    setStatusFilter(filters.statusFilter);
    setResumeFilter(filters.resumeFilter);
    setSort(filters.sort);
    setRequestedPage(1);
    setInspectedId(null);
    setShowSelected(false);
    setAdvanceReview(null);
    writeUrl({
      filter: filters.statusFilter === "ALL" ? null : filters.statusFilter,
      resume: filters.resumeFilter === "ALL" ? null : filters.resumeFilter,
      sort: formatRosterSort(filters.sort),
      query: null,
      page: null,
      inspect: null,
    });
  }

  // The inspector follows the roster's own filtered, sorted order, across pages.
  const inspectedIndex = inspectedId ? rosterApplications.findIndex((application) => application.id === inspectedId) : -1;
  const inspected = inspectedId ? boardApplications.find((application) => application.id === inspectedId) ?? null : null;

  // Coming back from the dossier reopens the panel on the same applicant.
  function dossierHrefWithInspect(applicationId: string) {
    const back = new URL(returnTo, "https://workspace.invalid");
    back.searchParams.set("inspect", applicationId);
    return withWorkspaceCycle(`/admin/applications/${applicationId}?${new URLSearchParams({ returnTo: `${back.pathname}${back.search}` })}`, cycleId);
  }

  function openInspector(applicationId: string) {
    setInspectedId(applicationId);
    writeUrl({ inspect: applicationId });
    const index = rosterApplications.findIndex((application) => application.id === applicationId);
    if (index >= 0) setRequestedPage(Math.floor(index / ROSTER_PAGE_SIZE) + 1);
  }

  function closeInspector() {
    const closing = inspectedId;
    setInspectedId(null);
    writeUrl({ inspect: null });
    // Hand focus back to the row the panel was showing, once the panel has unmounted.
    if (closing) window.requestAnimationFrame(() => { focusDataTableRow(closing); });
  }

  function stepInspector(delta: 1 | -1) {
    const target = rosterApplications[inspectedIndex + delta];
    if (target) openInspector(target.id);
  }

  const decidedCount = boardApplications.filter((application) => DECIDED_PIPELINE_STATUSES.has(application.status)).length;
  const draggingApplication = draggingApplicationId
    ? boardApplications.find((application) => application.id === draggingApplicationId) ?? null
    : null;
  const legalDropStatuses = draggingApplication
    ? new Set([draggingApplication.status, ...applicationDestinations(transitionHints, draggingApplication.status, canAdvance)])
    : null;
  const savedViewKey = `mecg:roster-views:${JSON.stringify([viewerId, cycleId, blind, showEvaluations])}`;
  const sortParam = formatRosterSort(sort);
  const returnTo = (() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    if (view !== "ALL") params.set("view", view);
    if (statusFilter !== "ALL") params.set("filter", statusFilter);
    if (resumeFilter !== "ALL") params.set("resume", resumeFilter);
    if (sortParam) params.set("sort", sortParam);
    if (showDecided) params.set("decided", "1");
    if (view === "ALL" && !showSelected && page > 1) params.set("page", String(page));
    const serialized = params.toString();
    return withWorkspaceCycle(serialized ? `/admin?${serialized}` : "/admin", cycleId);
  })();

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
        <BulkActionBar
          count={selectedApplications.length}
          hiddenCount={hiddenSelectedCount}
          actions={
            <>
              <button type="button" disabled={advancePending || !eligibleMatches.length} className="button-ghost-light text-sm" onClick={selectEligibleMatches}>{selectEligibleLabel}</button>
              <button type="button" disabled={advancePending || !selectedApplications.length} aria-pressed={showSelected && view === "ALL"} className="button-ghost-light text-sm" onClick={() => { setView("ALL"); setShowSelected((current) => view !== "ALL" || !current); setRequestedPage(1); }}>{showSelected && view === "ALL" ? "Show filtered applicants" : "Show selected"}</button>
              <button type="button" disabled={advancePending || !selectedIds.size} className="button-ghost-light text-sm" onClick={() => { setSelectedIds(new Set()); setAdvanceReview(null); setShowSelected(false); }}>Clear selection</button>
              <button ref={advanceTriggerRef} type="button" disabled={advancePending || !selectedApplications.length} className="button-light text-sm" onClick={() => reviewAdvancement(selectedIds)}>Review advancement</button>
            </>
          }
        >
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
        </BulkActionBar>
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
            onSortChange={changeSort}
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
            onTogglePage={toggleVisiblePage}
            selectionPending={advancePending}
            returnTo={returnTo}
            blind={blind}
            showEvaluations={showEvaluations}
            inspectedId={inspectedId}
            onInspect={openInspector}
            savedViews={
              <RosterSavedViews
                key={savedViewKey}
                storageKey={savedViewKey}
                filters={{ statusFilter, resumeFilter, sort }}
                blind={blind}
                showEvaluations={showEvaluations}
                onApply={applySavedView}
              />
            }
          />
        </div>
      ) : (
        <div key="pipeline" className="panel-seat">
          {canOperate && !transitionHints && (
            <p role="status" className="mt-3 text-sm text-muted">Stage moves are unavailable. Reload to try again.</p>
          )}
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
            transitionHints={transitionHints}
            canAdvance={canAdvance}
            canOperate={canOperate}
            advancePending={advancePending}
            reviewAdvancement={reviewAdvancement}
            movingIds={movingIds}
            cycleId={cycleId}
            returnTo={returnTo}
            blind={blind}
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
      <ApplicantInspector
        application={view === "ALL" ? inspected : null}
        open={view === "ALL" && inspected !== null}
        blind={blind}
        showEvaluations={showEvaluations}
        dossierHref={inspected ? dossierHrefWithInspect(inspected.id) : ""}
        position={inspectedIndex >= 0 ? `${inspectedIndex + 1} of ${rosterApplications.length}` : undefined}
        onClose={closeInspector}
        onPrev={inspectedIndex > 0 ? () => stepInspector(-1) : null}
        onNext={inspectedIndex >= 0 && inspectedIndex < rosterApplications.length - 1 ? () => stepInspector(1) : null}
      />
    </section>
  );
}

export default function PipelineBoard(props: PipelineBoardProps) {
  return (
    <Suspense fallback={null}>
      <PipelineBoardInner {...props} />
    </Suspense>
  );
}
