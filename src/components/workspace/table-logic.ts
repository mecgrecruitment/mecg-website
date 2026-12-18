// Pure logic behind DataTable: URL sort params, row selection and the keyboard
// reducer. Kept free of React and the DOM so node:test can exercise it.

export type SortDirection = "asc" | "desc";
export type TableSort = { key: string; dir: SortDirection };

/**
 * Parse a `sort` URL value of the form `key` (ascending) or `-key` (descending).
 * Anything that is not an allowed key falls back, so a stale or hand-edited URL
 * never produces an unsorted or crashing table.
 */
export function parseSortParam(value: string | null | undefined, allowed: readonly string[], fallback: TableSort): TableSort {
  if (!value) return fallback;
  const dir: SortDirection = value.startsWith("-") ? "desc" : "asc";
  const key = value.replace(/^-/, "");
  return allowed.includes(key) ? { key, dir } : fallback;
}

/** Inverse of parseSortParam. The default sort serializes to null so URLs stay clean. */
export function formatSortParam(sort: TableSort, fallback: TableSort): string | null {
  if (sort.key === fallback.key && sort.dir === fallback.dir) return null;
  return sort.dir === "desc" ? `-${sort.key}` : sort.key;
}

/**
 * What a click on a column header does: a new column starts ascending (or in its
 * preferred first direction), the active column flips.
 */
export function nextSort(current: TableSort, key: string, firstDirection: SortDirection = "asc"): TableSort {
  if (current.key !== key) return { key, dir: firstDirection };
  return { key, dir: current.dir === "asc" ? "desc" : "asc" };
}

export function ariaSortFor(current: TableSort | undefined, key: string): "ascending" | "descending" | "none" {
  if (!current || current.key !== key) return "none";
  return current.dir === "asc" ? "ascending" : "descending";
}

/** Locale-aware compare that keeps empty values last in either direction. */
export function compareWithBlanksLast(a: string | number | null | undefined, b: string | number | null | undefined, dir: SortDirection) {
  const blankA = a === null || a === undefined || a === "";
  const blankB = b === null || b === undefined || b === "";
  if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
  const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });
  return dir === "asc" ? result : -result;
}

// ---- selection -------------------------------------------------------------

export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export type PageSelectionState = "none" | "some" | "all";

export function pageSelectionState(selected: ReadonlySet<string>, selectableIds: readonly string[]): PageSelectionState {
  if (selectableIds.length === 0) return "none";
  const count = selectableIds.filter((id) => selected.has(id)).length;
  return count === 0 ? "none" : count === selectableIds.length ? "all" : "some";
}

/** Header checkbox: select every selectable row on the page, or clear them when all are already chosen. */
export function togglePage(selected: ReadonlySet<string>, selectableIds: readonly string[]): Set<string> {
  const next = new Set(selected);
  if (pageSelectionState(selected, selectableIds) === "all") for (const id of selectableIds) next.delete(id);
  else for (const id of selectableIds) next.add(id);
  return next;
}

// ---- keyboard --------------------------------------------------------------

export type RowKeyResult =
  | { type: "focus"; index: number }
  | { type: "open"; index: number }
  | { type: "toggle"; index: number }
  | null;

/**
 * Keyboard grammar for a list of rows: J/K and the arrow keys move, Home/End jump,
 * Enter opens and x or Space toggles selection. Moving clamps at the ends rather
 * than wrapping, so holding a key cannot lose the reader's place.
 * `current` is -1 when no row holds focus yet; the first move then lands on row 0.
 */
export function rowKeyReducer(key: string, current: number, count: number, modifiers: { meta?: boolean; ctrl?: boolean; alt?: boolean } = {}): RowKeyResult {
  if (count <= 0 || modifiers.meta || modifiers.ctrl || modifiers.alt) return null;
  const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
  switch (key) {
    case "j":
    case "J":
    case "ArrowDown":
      return { type: "focus", index: current < 0 ? 0 : clamp(current + 1) };
    case "k":
    case "K":
    case "ArrowUp":
      return { type: "focus", index: current < 0 ? 0 : clamp(current - 1) };
    case "Home":
      return { type: "focus", index: 0 };
    case "End":
      return { type: "focus", index: count - 1 };
    case "Enter":
      return current >= 0 ? { type: "open", index: current } : null;
    case "x":
    case "X":
    case " ":
      return current >= 0 ? { type: "toggle", index: current } : null;
    default:
      return null;
  }
}

/** True for elements where printable keys are text, so list shortcuts must not fire. */
export function isTextEntryTarget(target: { tagName?: string; isContentEditable?: boolean; type?: string } | null | undefined) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return !["checkbox", "radio", "button", "submit", "reset"].includes(target.type ?? "text");
  return false;
}
