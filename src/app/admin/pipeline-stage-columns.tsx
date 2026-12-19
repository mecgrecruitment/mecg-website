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
import { initials } from "@/lib/initials";
import { applicationStatusLabel } from "@/lib/labels";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { TransitionHints } from "@/lib/transitions";
import { DECIDED_PIPELINE_STATUSES, PIPELINE_STATUSES, type PipelineStatus } from "@/lib/workflow";
import { KANBAN_TRACK_CLASS_NAME, applicationDestinations } from "./pipeline-kanban";
import PipelineStatusForm from "./pipeline-status-form";
import { matchesApplicant } from "./recruitment-roster-search";
import type { PipelineApplication } from "./pipeline-board";

const ACTIVE_STATUSES = PIPELINE_STATUSES.filter((status) => !DECIDED_PIPELINE_STATUSES.has(status));
const COLUMN_SEARCH_THRESHOLD = 8;

function ApplicantCard({
  application,
  canOperate,
  destinations,
  cycleId,
  controlId,
  returnTo,
  dragHandleProps,
  dragHandleRef,
  isDragging = false,
  isMoving = false,
  blind = false,
}: {
  blind?: boolean;
  application: PipelineApplication;
  canOperate: boolean;
  destinations: readonly PipelineStatus[];
  cycleId: string;
  controlId: string;
  returnTo: string;
  dragHandleProps?: DraggableProvidedDragHandleProps | null;
  dragHandleRef?: (element: HTMLButtonElement | null) => void;
  isDragging?: boolean;
  isMoving?: boolean;
}) {
  // Plain <img>: same-origin route, no images.remotePatterns configured, and the
  // initials stay as the fallback for a missing or unreadable photo.
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <div className={`flex flex-col gap-2 rounded-xl bg-white p-3 transition-[box-shadow,opacity] ${isDragging ? "shadow-pop" : "shadow-xs"} ${isMoving ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2">
        {dragHandleProps && (
          <button
            type="button"
            ref={dragHandleRef}
            {...dragHandleProps}
            data-drag-handle-id={application.id}
            aria-label={`Move ${application.name}`}
            className="hidden h-10 w-10 shrink-0 touch-none items-center justify-center rounded-lg text-muted transition-[background-color,transform] hover:bg-mecg-blue/10 hover:text-mecg-navy active:scale-[0.96] sm:inline-flex"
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
        {application.hasHeadshot && !photoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route, no images.remotePatterns
          <img
            src={`/api/admin/applications/${application.id}/headshot`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="h-[26px] w-[26px] shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-mecg-navy text-xs font-semibold text-white">
            {initials(application.name)}
          </span>
        )}
        <Link href={withWorkspaceCycle(`/admin/applications/${application.id}?${new URLSearchParams({ returnTo })}`, cycleId)} className="inline-flex min-h-10 items-center text-sm font-semibold text-mecg-navy hover:underline">
          {application.name}
        </Link>
      </div>
      {!blind && <p className="flex items-center gap-1 text-xs text-muted">
        {application.hasResume ? (
          <>
            <svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-muted" aria-hidden="true">
              <path d="M4 10.5l4 4 8-9" />
            </svg>
            <span className="text-muted">Resume on file</span>
          </>
        ) : (
          "No resume"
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
          destinations={destinations}
        />
      )}
    </div>
  );
}

type StageColumnsProps = {
  searchResults: PipelineApplication[];
  query: string;
  columnQueries: Partial<Record<PipelineStatus, string>>;
  onColumnQuery: (status: PipelineStatus, value: string) => void;
  dragging: boolean;
  legalDropStatuses: ReadonlySet<PipelineStatus> | null;
  transitionHints: TransitionHints;
  canAdvance: boolean;
  canOperate: boolean;
  advancePending: boolean;
  reviewAdvancement: (ids: ReadonlySet<string>) => void;
  movingIds: ReadonlySet<string>;
  cycleId: string;
  returnTo: string;
  blind?: boolean;
  rememberDragHandle: (id: string, element: HTMLButtonElement | null) => void;
  onDragStart: (start: DragStart) => void;
  onDragEnd: (result: DropResult) => void;
};

export default function PipelineStageColumns({
  searchResults, query, columnQueries, onColumnQuery, dragging, legalDropStatuses, transitionHints,
  canAdvance, canOperate, advancePending, reviewAdvancement, movingIds,
  cycleId, returnTo, blind = false, rememberDragHandle, onDragStart, onDragEnd,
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

  return (
    <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className={KANBAN_TRACK_CLASS_NAME} tabIndex={0} role="region" aria-label="Applicants by stage">
        {ACTIVE_STATUSES.map((status) => {
          const stageApplications = byStage.get(status) ?? [];
          const columnTerm = (columnQueries[status] ?? "").trim().toLowerCase();
          const column = columnTerm ? stageApplications.filter((application) => matchesApplicant(application, columnTerm)) : stageApplications;
          const acceptsDraggedCard = legalDropStatuses?.has(status) ?? true;
          return (
            <article
              key={status}
              className={`flex min-h-40 flex-col rounded-xl bg-wash p-3 inset-ring inset-ring-line transition-opacity ${dragging && !acceptsDraggedCard ? "opacity-45" : ""}`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                <p className="text-sm font-semibold text-muted">{applicationStatusLabel(status)}</p>
                <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-mecg-navy/10 px-2 py-0.5 tabular text-xs font-bold text-muted">
                  {columnTerm ? `${column.length}/${stageApplications.length}` : stageApplications.length}
                </span>
              </div>
              {status === "ELIGIBLE" && canAdvance && column.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-2 px-0.5">
                  <button type="button" disabled={advancePending} className="button-secondary text-xs" onClick={() => reviewAdvancement(new Set(column.map((application) => application.id)))}>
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
              <Droppable
                droppableId={status}
                isDropDisabled={dragging && !acceptsDraggedCard}
              >
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={`flex min-h-28 max-h-[68vh] flex-1 flex-col gap-2 overflow-y-auto rounded-xl transition-[background-color,box-shadow] ${snapshot.isDraggingOver ? "bg-mecg-blue/10 inset-ring-2 inset-ring-mecg-blue/30" : ""}`}
                  >
                    {column.length === 0 && (
                      <div className={`flex min-h-28 flex-1 items-center justify-center rounded-xl border-[1.5px] border-dashed p-3 text-center ${snapshot.isDraggingOver ? "border-mecg-blue/45" : "border-line"}`}>
                        <p className="text-xs text-muted">
                          {snapshot.isDraggingOver ? "Drop here" : dragging && !acceptsDraggedCard ? "Not a legal next stage" : query || columnTerm ? "No matches" : "No applicants yet"}
                        </p>
                      </div>
                    )}
                    {column.map((application, index) => {
                      const isMoving = movingIds.has(application.id);
                      const destinations = applicationDestinations(transitionHints, application.status, canAdvance);
                      return (
                        <Draggable
                          key={application.id}
                          draggableId={application.id}
                          index={index}
                          isDragDisabled={!canOperate || isMoving || destinations.length === 0}
                        >
                          {(draggableProvided, draggableSnapshot) => (
                            <div
                              ref={draggableProvided.innerRef}
                              {...draggableProvided.draggableProps}
                              style={draggableProvided.draggableProps.style}
                            >
                              <ApplicantCard
                                application={application}
                                canOperate={canOperate}
                                destinations={destinations}
                                cycleId={cycleId}
                                controlId={application.id}
                                returnTo={returnTo}
                                dragHandleProps={draggableProvided.dragHandleProps}
                                dragHandleRef={(element) => rememberDragHandle(application.id, element)}
                                isDragging={draggableSnapshot.isDragging}
                                isMoving={isMoving}
                                blind={blind}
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
            </article>
          );
        })}
      </div>
    </DragDropContext>
  );
}
