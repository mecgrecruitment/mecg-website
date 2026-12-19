"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import ConfirmDialog from "@/components/workspace/confirm-dialog";
import { isPipelineStatus, type PipelineStatus } from "@/lib/workflow";
import { DEFAULT_ROSTER_SORT, ROSTER_SORT_KEYS, type RosterSort } from "./roster-sort";

export type RosterFilters = {
  statusFilter: "ALL" | PipelineStatus;
  resumeFilter: "ALL" | "ON_FILE" | "MISSING";
  sort: RosterSort;
};

type SavedView = RosterFilters & { name: string };

const changeEvent = "mecg:roster-views-change";
const maxNameLength = 48;

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

function getServerSnapshot() {
  return null;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function isSavedView(value: unknown): value is SavedView {
  if (!value || typeof value !== "object") return false;
  const { name, statusFilter, resumeFilter, sort } = value as Partial<SavedView>;
  return typeof name === "string" && Boolean(name.trim()) && name.length <= maxNameLength
    && (statusFilter === "ALL" || (typeof statusFilter === "string" && isPipelineStatus(statusFilter)))
    && (resumeFilter === "ALL" || resumeFilter === "ON_FILE" || resumeFilter === "MISSING")
    && !!sort && ROSTER_SORT_KEYS.includes(sort.key) && (sort.dir === "asc" || sort.dir === "desc");
}

function readViews(raw: string | null): SavedView[] {
  try {
    const decoded: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(decoded) ? decoded.filter(isSavedView) : [];
  } catch {
    return [];
  }
}

export default function RosterSavedViews({
  storageKey, filters, blind, showEvaluations, onApply,
}: {
  storageKey: string;
  filters: RosterFilters;
  blind: boolean;
  showEvaluations: boolean;
  onApply: (filters: RosterFilters) => void;
}) {
  const raw = useSyncExternalStore(subscribe, () => readStorage(storageKey), getServerSnapshot);
  const views = readViews(raw);
  const [name, setName] = useState("");
  const [selection, setSelection] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const selected = views.find((view) => view.name === selection);

  function writeViews(next: SavedView[]) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setNotice({ error: true, text: "This browser couldn’t save your roster views." });
      return false;
    }
    window.dispatchEvent(new Event(changeEvent));
    return true;
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = name.trim();
    if (!label) {
      setNotice({ error: true, text: "Enter a name for this view." });
      return;
    }
    const current = readViews(readStorage(storageKey));
    if (current.some((view) => view.name.toLowerCase() === label.toLowerCase())) {
      setNotice({ error: true, text: "A view with that name already exists." });
      return;
    }
    if (writeViews([...current, {
      name: label,
      statusFilter: filters.statusFilter,
      resumeFilter: blind ? "ALL" : filters.resumeFilter,
      sort: filters.sort.key === "evals" && !showEvaluations ? DEFAULT_ROSTER_SORT : filters.sort,
    }])) {
      setName("");
      setSelection(label);
      setNotice({ error: false, text: "View saved." });
    }
  }

  function remove() {
    if (writeViews(readViews(readStorage(storageKey)).filter((view) => view.name !== removing))) {
      setRemoving(null);
      setSelection("");
      window.requestAnimationFrame(() => selectRef.current?.focus());
      setNotice({ error: false, text: "View removed." });
    }
  }

  return (
    <details className="border-t border-line px-4">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Saved views</summary>
      <p className="mb-3 text-xs text-muted">Filters and sort are saved in this browser. Search text is excluded.</p>
      <div className="grid gap-4 pb-3 sm:grid-cols-2">
        <form onSubmit={save} className="flex min-w-0 flex-wrap items-end gap-2">
          <label className="min-w-0 grow basis-32 text-xs font-medium text-muted">
            <span className="mb-1 block">View name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={maxNameLength} className="field-control min-h-11 w-full text-sm" />
          </label>
          <button type="submit" className="button-secondary text-sm">Save current view</button>
        </form>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <label className="min-w-0 grow basis-32 text-xs font-medium text-muted">
            <span className="mb-1 block">Saved view</span>
            <select ref={selectRef} value={selected?.name ?? ""} onChange={(event) => { setSelection(event.target.value); setNotice(null); }} className="select-control w-full text-sm">
              <option value="">{views.length ? "Choose a view" : "No saved views"}</option>
              {views.map((view) => <option key={view.name} value={view.name}>{view.name}</option>)}
            </select>
          </label>
          <button type="button" className="button-secondary text-sm" disabled={!selected} onClick={() => {
            if (!selected) return;
            onApply({
              statusFilter: selected.statusFilter,
              resumeFilter: blind ? "ALL" : selected.resumeFilter,
              sort: selected.sort.key === "evals" && !showEvaluations ? DEFAULT_ROSTER_SORT : selected.sort,
            });
            setNotice({ error: false, text: "View applied." });
          }}>Apply view</button>
          <button type="button" className="button-secondary text-sm" disabled={!selected} onClick={() => {
            if (!selected) return;
            setNotice(null);
            setRemoving(selected.name);
          }}>Remove view</button>
        </div>
      </div>
      {!removing && notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "pb-3 text-sm text-danger" : "pb-3 text-sm text-muted"}>{notice.text}</p>}
      <ConfirmDialog
        open={removing !== null}
        title="Remove saved view?"
        confirmLabel="Remove view"
        tone="danger"
        error={removing && notice?.error ? notice.text : null}
        onConfirm={remove}
        onCancel={() => { setRemoving(null); setNotice(null); }}
      >
        {removing}
      </ConfirmDialog>
    </details>
  );
}
