"use client";

import { useMemo, useState } from "react";
import Link from "@/components/workspace-link";
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DragStart,
  type DraggableProvidedDragHandleProps,
  type DropResult,
} from "@hello-pangea/dnd";
import { canonicalMajor } from "@/lib/major";
import { applicationStatusLabel } from "@/lib/labels";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { DECIDED_PIPELINE_STATUSES, PIPELINE_STATUSES, type PipelineStatus } from "@/lib/workflow";
import { KANBAN_TRACK_CLASS_NAME, kanbanDropStatuses } from "./pipeline-kanban";
import PipelineStatusForm from "./pipeline-status-form";
import { matchesApplicant } from "./recruitment-roster-search";
import type { BoardStage, PipelineApplication } from "./pipeline-board";

const ACTIVE_STATUSES = PIPELINE_STATUSES.filter((status) => !DECIDED_PIPELINE_STATUSES.has(status));
const COLUMN_SEARCH_THRESHOLD = 8;

function ApplicantCard({
  application,
  blind,
  canOperate,
  canAdvance,
  cycleId,
  controlId,
  returnTo,
  dragHandleProps,
  dragHandleRef,
  isDragging = false,
  isMoving = false,
}: {
  application: PipelineApplication;
  blind: boolean;
  canOperate: boolean;
  canAdvance: boolean;
  cycleId: string;
  controlId: string;
  returnTo: string;
  dragHandleProps?: DraggableProvidedDragHandleProps | null;
  dragHandleRef?: (element: HTMLButtonElement | null) => void;
  isDragging?: boolean;
  isMoving?: boolean;
}) {
  // A missing headshot leaves the space for the name and matching fields.
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <div className={`pipeline-applicant flex flex-col gap-3 rounded-lg bg-white p-4 transition-[box-shadow,opacity] ${isDragging ? "shadow-pop" : "inset-ring inset-ring-line"} ${isMoving ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2">
        {dragHandleProps && (
          <button
            type="button"
            ref={dragHandleRef}
            {...dragHandleProps}
            data-drag-handle-id={application.id}
            aria-label={`Move ${application.name}`}
            className="hidden h-11 w-11 shrink-0 touch-none items-center justify-center rounded-lg text-muted transition-[background-color,transform] hover:bg-mecg-blue/10 hover:text-mecg-navy active:scale-[0.96] sm:inline-flex"
          >
            <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="4" r="1.25" />
              <circle cx="11" cy="4" r="1.25" />
              <circle cx="5" cy="9" r="1.25" />
              <circle cx="11" cy="9" r="1.25" />
              <circle cx="5" cy="14" r="1.25" />
              <circle cx="11" cy="14" r="1.25" />
            </svg>
          </button>
        )}
        {!blind && application.hasHeadshot && !photoFailed && (
          // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route, no images.remotePatterns
          <img
            src={`/api/admin/applications/${application.id}/headshot`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="h-[26px] w-[26px] shrink-0 rounded-full object-cover"
          />
        )}
        <Link href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)} className="inline-flex min-h-11 min-w-0 items-center text-lg font-bold text-mecg-navy hover:underline">
          {application.name}
        </Link>
      </div>
      {!blind && (application.contact || application.major) && (
        <div className="pipeline-contact">
          {application.contact && <p>{application.contact}</p>}
          {application.major && <p>{canonicalMajor(application.major)}</p>}
        </div>
      )}
      {!blind && <p className={`flex items-center gap-1 text-sm ${application.hasResume ? "text-muted" : "font-semibold text-mecg-orange-ink"}`}>
        {application.hasResume ? (
          <>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-muted" aria-hidden="true">
              <path d="M4 10.5l4 4 8-9" />
            </svg>
            <span className="text-muted">Resume on file</span>
          </>
        ) : (
          "Missing resume"
        )}
      </p>}
      {canOperate && (
        <PipelineStatusForm
          applicationId={application.id}
          cycleId={cycleId}
          status={application.status}
          controlId={controlId}
          compact
          disabled={isMoving}
          canAdvance={canAdvance}
        />
      )}
    </div>
  );
}

type StageColumnsProps = {
  stage: BoardStage;
  onStageChange: (stage: BoardStage) => void;
  searchResults: PipelineApplication[];
  query: string;
  columnQueries: Partial<Record<PipelineStatus, string>>;
  onColumnQuery: (status: PipelineStatus, value: string) => void;
  dragging: boolean;
  legalDropStatuses: ReadonlySet<PipelineStatus> | null;
  canAdvance: boolean;
  blind: boolean;
  canOperate: boolean;
  advancePending: boolean;
  reviewAdvancement: (ids: ReadonlySet<string>, trigger: HTMLButtonElement) => void;
  movingIds: ReadonlySet<string>;
  cycleId: string;
  returnTo: string;
  rememberDragHandle: (id: string, element: HTMLButtonElement | null) => void;
  onDragStart: (start: DragStart) => void;
  onDragEnd: (result: DropResult) => void;
};

export default function PipelineStageColumns({
  stage, onStageChange, searchResults, query, columnQueries, onColumnQuery, dragging, legalDropStatuses,
  blind, canAdvance, canOperate, advancePending, reviewAdvancement, movingIds,
  cycleId, returnTo, rememberDragHandle, onDragStart, onDragEnd,
}: StageColumnsProps) {
  const byStage = useMemo(() => {
    const groups = new Map<PipelineStatus, PipelineApplication[]>();
    for (const application of searchResults) {
      const group = groups.get(application.status);
      if (group) group.push(application);
      else groups.set(application.status, [application]);
    }
    return groups;
  }, [searchResults]);

  // One stage at a time keeps a long queue readable on any screen. "All stages"
  // restores the full board for comparing stages and dragging between them.
  const selected = stage;
  const focused = selected !== "ALL";

  function lane(status: PipelineStatus, withDrag: boolean) {
    const stageApplications = byStage.get(status) ?? [];
    const columnTerm = (columnQueries[status] ?? "").trim().toLowerCase();
    const column = columnTerm ? stageApplications.filter((application) => matchesApplicant(application, columnTerm)) : stageApplications;
    const acceptsDraggedCard = legalDropStatuses?.has(status) ?? true;
    const empty = (dropping: boolean) => (
      <div className={`flex min-h-16 items-center justify-center rounded-lg border border-dashed p-3 text-center ${dropping ? "border-mecg-blue/45" : "border-line"}`}>
        <p className="text-sm text-muted">
          {dropping ? "Drop here" : dragging && !acceptsDraggedCard ? "Not a legal next stage" : query || columnTerm ? "No matches" : "No applicants in this stage"}
        </p>
      </div>
    );
    return (
      <article
        key={status}
        aria-labelledby={`stage-lane-${status}`}
        className={`pipeline-lane flex min-w-0 flex-col rounded-lg bg-paper p-3 inset-ring inset-ring-line transition-opacity ${dragging && !acceptsDraggedCard ? "opacity-45" : ""}`}
      >
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <h3 id={`stage-lane-${status}`} className="pipeline-lane-title text-base font-semibold text-mecg-navy">{applicationStatusLabel(status)}</h3>
          <span className={`inline-flex items-center justify-center rounded-md px-2 py-1 tabular text-sm font-bold ${status === "FINAL_REVIEW" && column.length ? "bg-mecg-orange/15 text-mecg-orange-ink" : "bg-wash text-muted"}`}>
            {columnTerm ? `${column.length}/${stageApplications.length}` : stageApplications.length}
          </span>
        </div>
        {status === "ELIGIBLE" && canAdvance && column.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 px-0.5">
            <button type="button" disabled={advancePending} className="button-secondary text-xs" onClick={(event) => reviewAdvancement(new Set(column.map((application) => application.id)), event.currentTarget)}>
              {columnTerm ? `Review ${column.length} shown` : `Review all ${column.length} for Speed Dating`}
            </button>
          </div>
        )}
        {(stageApplications.length > COLUMN_SEARCH_THRESHOLD || columnTerm) && (
          <label className="mb-2 block">
            <span className="sr-only">Search {applicationStatusLabel(status)}</span>
            <input
              type="search"
              value={columnQueries[status] ?? ""}
              onChange={(event) => onColumnQuery(status, event.target.value)}
              placeholder="Search this stage…"
              className="field-control min-h-9 w-full rounded-lg bg-white text-sm"
            />
          </label>
        )}
        {withDrag ? (
          <Droppable droppableId={status} isDropDisabled={dragging && !acceptsDraggedCard}>
            {(provided, snapshot) => (
              <div
                ref={provided.innerRef}
                {...provided.droppableProps}
                className={`flex min-h-16 max-h-[68vh] flex-col gap-2 overflow-y-auto rounded-lg transition-[background-color,box-shadow] ${snapshot.isDraggingOver ? "bg-mecg-blue/10 inset-ring-2 inset-ring-mecg-blue/30" : ""}`}
              >
                {column.length === 0 && empty(snapshot.isDraggingOver)}
                {column.map((application, index) => {
                  const isMoving = movingIds.has(application.id);
                  const hasDestination = kanbanDropStatuses(application.status, canAdvance).some(
                    (candidate) => candidate !== application.status,
                  );
                  return (
                    <Draggable
                      key={application.id}
                      draggableId={application.id}
                      index={index}
                      isDragDisabled={!canOperate || isMoving || !hasDestination}
                    >
                      {(draggableProvided, draggableSnapshot) => (
                        <div
                          ref={draggableProvided.innerRef}
                          {...draggableProvided.draggableProps}
                          style={draggableProvided.draggableProps.style}
                        >
                          <ApplicantCard
                            application={application}
                            blind={blind} canOperate={canOperate}
                            canAdvance={canAdvance}
                            cycleId={cycleId}
                            controlId={application.id}
                            returnTo={returnTo}
                            dragHandleProps={draggableProvided.dragHandleProps}
                            dragHandleRef={(element) => rememberDragHandle(application.id, element)}
                            isDragging={draggableSnapshot.isDragging}
                            isMoving={isMoving}
                          />
                        </div>
                      )}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        ) : column.length === 0 ? empty(false) : (
          <ul className="pipeline-stage-grid" aria-label={`${applicationStatusLabel(status)} applicants`}>
            {column.map((application) => (
              <li key={application.id}>
                <ApplicantCard
                  application={application}
                  blind={blind} canOperate={canOperate}
                  canAdvance={canAdvance}
                  cycleId={cycleId}
                  controlId={application.id}
                  returnTo={returnTo}
                  isMoving={movingIds.has(application.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  }

  const options: { value: BoardStage; label: string; count: number | null }[] = [
    ...ACTIVE_STATUSES.map((status) => ({ value: status as BoardStage, label: applicationStatusLabel(status), count: byStage.get(status)?.length ?? 0 })),
    { value: "ALL", label: "All stages", count: null },
  ];

  return (
    <div role="region" aria-label="Applicants by stage">
      <label className="pipeline-stage-select text-sm font-medium text-muted">
        <span className="mb-1 block">Show stage</span>
        <select
          value={selected}
          onChange={(event) => {
            const value = event.target.value;
            const option = options.find((candidate) => candidate.value === value);
            if (option) onStageChange(option.value);
          }}
          className="select-control w-full text-sm"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.count === null ? option.label : `${option.label} · ${option.count}`}</option>
          ))}
        </select>
      </label>
      <div className="pipeline-stage-picker" role="group" aria-label="Show stage">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected === option.value}
            data-empty={option.count === 0 ? "" : undefined}
            data-attention={option.value === "FINAL_REVIEW" && option.count ? "" : undefined}
            onClick={() => onStageChange(option.value)}
            className="pipeline-stage-option"
          >
            <span>{option.label}</span>
            {option.count !== null && <span className="pipeline-stage-option-count">{option.count}</span>}
          </button>
        ))}
      </div>
      {focused ? (
        <div className="pipeline-focus">{lane(selected, false)}</div>
      ) : (
        <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
          {canOperate && <p className="pipeline-board-hint">Drag a card by its handle or choose a stage and select Move.</p>}
          <div className={KANBAN_TRACK_CLASS_NAME} tabIndex={0} role="group" aria-label="All stages">
            {ACTIVE_STATUSES.map((status) => lane(status, true))}
          </div>
        </DragDropContext>
      )}
    </div>
  );
}
