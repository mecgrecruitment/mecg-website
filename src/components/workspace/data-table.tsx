"use client";
// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import "./workspace-primitives.css";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "@/components/workspace-link";
import {
  ariaSortFor,
  isTextEntryTarget,
  nextSort,
  pageSelectionState,
  rowKeyReducer,
  type SortDirection,
  type TableSort,
} from "./table-logic";

export type DataTableColumn = {
  key: string;
  /** Visible header text. Also the accessible name of the sort control. */
  header: string;
  sortable?: boolean;
  /** Direction the first click sorts in (dates and counts usually want "desc"). */
  firstSort?: SortDirection;
  align?: "end";
  /** The column that identifies the row. It may wrap and keeps a readable minimum width; others stay on one line. */
  primary?: boolean;
  /** Hidden when the table is narrow; put anything essential in the primary column's cell. */
  secondary?: boolean;
  /** Hidden at medium widths too, for columns the inspector repeats. */
  tertiary?: boolean;
  /** Keep the header for assistive tech but draw nothing (action columns). */
  hideHeader?: boolean;
  width?: string;
};

export type DataTableRow = {
  id: string;
  /** Names the row for its checkbox and for assistive tech, e.g. the applicant's name. */
  label: string;
  /** Serializable per-column content, so a server component can build rows. */
  cells: Record<string, ReactNode>;
  /** False hides the row's checkbox (e.g. a status that cannot be bulk-advanced). Default true. */
  selectable?: boolean;
};

export type DataTableSelection = {
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** Receives the page's selectable ids; the header checkbox adds or removes them all. */
  onTogglePage: (ids: string[]) => void;
  disabled?: boolean;
};

const escapeId = (id: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&"));

/** Focus a row by id, for restoring focus after an inspector or dialog closes. */
export function focusDataTableRow(id: string) {
  const row = document.querySelector<HTMLElement>(`tr[data-row-id="${escapeId(id)}"]`);
  row?.focus({ preventScroll: false });
  return Boolean(row);
}

const columnClass = (column: DataTableColumn) => [column.secondary && "ws-col-secondary", column.tertiary && "ws-col-tertiary"].filter(Boolean).join(" ") || undefined;

const INTERACTIVE = "a,button,input,select,textarea,label,summary,[role='button']";

function SortGlyph({ dir }: { dir: "asc" | "desc" | "none" }) {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true" className="ws-sort-glyph" data-dir={dir}>
      <path d="M5 1.5 8.5 5h-7z" fill="currentColor" opacity={dir === "desc" ? 0.25 : dir === "asc" ? 1 : 0.4} />
      <path d="M5 10.5 1.5 7h7z" fill="currentColor" opacity={dir === "asc" ? 0.25 : dir === "desc" ? 1 : 0.4} />
    </svg>
  );
}

/**
 * Semantic <table> for operator lists.
 *
 * - Sorting is controlled: pass `sort` plus either `onSortChange` (client state)
 *   or `sortHref` (URL-driven, rendered as links so it works from a server page).
 * - J/K or ↑/↓ move row focus, Home/End jump, Enter opens, X or Space selects.
 *   Shortcuts never fire while typing in a field.
 * - Row focus is roving: one row is in the tab order, so Tab does not walk 30 rows.
 * - `activeId` marks the row an inspector is showing; `followFocus` makes row
 *   movement re-open the inspector on the newly focused row.
 */
export default function DataTable({
  caption,
  columns,
  rows,
  sort,
  onSortChange,
  sortHref,
  selection,
  activeId = null,
  onOpen,
  followFocus = false,
  empty,
  hint = true,
  className = "",
}: {
  caption: string;
  columns: readonly DataTableColumn[];
  rows: readonly DataTableRow[];
  sort?: TableSort;
  onSortChange?: (sort: TableSort) => void;
  sortHref?: (sort: TableSort) => string;
  selection?: DataTableSelection;
  activeId?: string | null;
  onOpen?: (id: string) => void;
  followFocus?: boolean;
  empty: ReactNode;
  hint?: boolean;
  className?: string;
}) {
  const [focusIndex, setFocusIndex] = useState(0);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const headerCheckbox = useRef<HTMLInputElement>(null);
  const selectableIds = selection ? rows.filter((row) => row.selectable !== false).map((row) => row.id) : [];
  const pageState = selection ? pageSelectionState(selection.selected, selectableIds) : "none";
  const tabStop = Math.min(focusIndex, Math.max(rows.length - 1, 0));

  useEffect(() => {
    if (headerCheckbox.current) headerCheckbox.current.indeterminate = pageState === "some";
  }, [pageState]);

  function onKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    if (event.defaultPrevented || !(event.target instanceof HTMLElement) || isTextEntryTarget(event.target)) return;
    const rowElement = event.target.closest<HTMLTableRowElement>("tr[data-row-id]");
    const current = rowElement ? rowRefs.current.indexOf(rowElement) : -1;
    const onRow = event.target === rowElement;
    // Enter and Space belong to a focused link, button or checkbox; only a focused row claims them.
    if ((event.key === "Enter" || event.key === " ") && !onRow) return;
    const result = rowKeyReducer(event.key, current, rows.length, { meta: event.metaKey, ctrl: event.ctrlKey, alt: event.altKey });
    if (!result) return;
    event.preventDefault();
    if (result.type === "focus") {
      setFocusIndex(result.index);
      rowRefs.current[result.index]?.focus();
      if (followFocus && onOpen) onOpen(rows[result.index].id);
    } else if (result.type === "open") {
      if (onOpen) onOpen(rows[result.index].id);
    } else if (selection && !selection.disabled && rows[result.index].selectable !== false) {
      selection.onToggle(rows[result.index].id);
    }
  }

  function onRowClick(event: MouseEvent<HTMLTableRowElement>, row: DataTableRow) {
    if (!onOpen || event.defaultPrevented || (event.target instanceof Element && event.target.closest(INTERACTIVE))) return;
    onOpen(row.id);
  }

  if (rows.length === 0) return <div className={`ws-table-empty ${className}`}>{empty}</div>;

  return (
    <div className={`ws-table-wrap ${className}`}>
      <table className="ws-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {selection && (
              <th scope="col" className="ws-col-select">
                <label className="ws-check">
                  <input
                    ref={headerCheckbox}
                    type="checkbox"
                    checked={pageState === "all"}
                    disabled={selection.disabled || selectableIds.length === 0}
                    onChange={() => selection.onTogglePage(selectableIds)}
                  />
                  <span className="sr-only">Select all {selectableIds.length} selectable rows on this page</span>
                </label>
              </th>
            )}
            {columns.map((column) => {
              const sortable = Boolean(column.sortable && sort && (onSortChange || sortHref));
              const target = sortable && sort ? nextSort(sort, column.key, column.firstSort) : null;
              const state = ariaSortFor(sort, column.key);
              const content = (
                <>
                  <span className={column.hideHeader ? "sr-only" : undefined}>{column.header}</span>
                  {sortable && <SortGlyph dir={state === "ascending" ? "asc" : state === "descending" ? "desc" : "none"} />}
                </>
              );
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.sortable ? state : undefined}
                  data-align={column.align}
                  data-primary={column.primary ? "" : undefined}
                  className={columnClass(column)}
                  style={column.width ? { width: column.width } : undefined}
                >
                  {target && sortHref ? (
                    <Link href={sortHref(target)} className="ws-sort" scroll={false}>{content}</Link>
                  ) : target && onSortChange ? (
                    <button type="button" className="ws-sort" onClick={() => onSortChange(target)}>{content}</button>
                  ) : content}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody onKeyDown={onKeyDown}>
          {rows.map((row, index) => {
            const selected = selection?.selected.has(row.id) ?? false;
            return (
              <tr
                key={row.id}
                ref={(element) => { rowRefs.current[index] = element; }}
                data-row-id={row.id}
                data-selected={selected ? "" : undefined}
                data-active={row.id === activeId ? "" : undefined}
                data-openable={onOpen ? "" : undefined}
                aria-current={row.id === activeId ? "true" : undefined}
                aria-keyshortcuts={onOpen ? "Enter" : undefined}
                tabIndex={index === tabStop ? 0 : -1}
                onFocus={() => setFocusIndex(index)}
                onClick={(event) => onRowClick(event, row)}
              >
                {selection && (
                  <td className="ws-col-select">
                    {row.selectable !== false && (
                      <label className="ws-check">
                        <input type="checkbox" checked={selected} disabled={selection.disabled} onChange={() => selection.onToggle(row.id)} />
                        <span className="sr-only">Select {row.label}</span>
                      </label>
                    )}
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.key} data-align={column.align} data-primary={column.primary ? "" : undefined} className={columnClass(column)}>
                    {row.cells[column.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {hint && onOpen && (
        <p className="ws-table-hint" aria-hidden="true">
          <kbd>J</kbd> <kbd>K</kbd> move · <kbd>Enter</kbd> open{selection ? <> · <kbd>X</kbd> select</> : null}
        </p>
      )}
    </div>
  );
}
