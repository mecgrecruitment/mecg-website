"use client";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import type {
  Command,
  Workspace,
  CompanyView,
  SummaryRow,
  SavedView,
} from "../../../lib/outreach/contract.ts";
import { type Page, type RecordTab, explanations } from "./grid-data";

export type Panel =
  | "packetBatch"
  | "recordActions"
  | "tools"
  | "controls"
  | "add"
  | "import"
  | "filters"
  | "columns"
  | "views"
  | "bulk"
  | "batch"
  | "lookup"
  | "kill"
  | "suppress"
  | "cut"
  | "revoke"
  | "close"
  | "approve"
  | "shortcuts"
  | "alerts"
  | "confirmRelease"
  | "resume"
  | "clearance"
  | "restore";
export type Service = {
  send: (query: unknown) => Promise<unknown>;
  upload: (data: FormData) => Promise<unknown>;
  file: (id: string, kind: "packet" | "file") => string;
};
export interface Controls {
  w: Workspace;
  page: Page;
  tab: RecordTab;
  co: CompanyView | null;
  panel: Panel | null;
  busy: boolean;
  offline: boolean;
  error: string;
  notice: string;
  stale: boolean;
  service: Service;
  view: SavedView;
  setView: (v: SavedView) => void;
  selected: Set<string>;
  select: (s: Set<string>) => void;
  navigate: (p: Page, company?: string, tab?: RecordTab) => void;
  open: (id: string, tab?: RecordTab) => void;
  show: (panel: Panel | null) => void;
  reload: () => Promise<void>;
  save: (command: Command, success?: string, after?: (value: unknown) => void) => Promise<boolean>;
  upload: (form: FormData, success: string) => Promise<boolean>;
  uploadPackets: (forms: FormData[], progress: (n: number) => void) => Promise<boolean>;
  setError: (s: string) => void;
}
export const DeskContext = createContext<Controls | null>(null);
export function useDesk() {
  return useContext(DeskContext)!;
}
export function Block({
  title,
  children,
  detail,
  action,
  id,
}: {
  title: string;
  children: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <section className="ow-block" id={id}>
      <div className="ow-heading">
        <div>
          <h3>{title}</h3>
          {detail && <p className="ow-meta">{detail}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Field({
  label,
  children,
  hint,
  wide,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className={"ow-field" + (wide ? " ow-wide" : "")}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Action({
  children,
  className = "",
  kind = "normal",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "quiet" | "danger" | "normal" }) {
  return (
    <button type="button" className={`ow-button ow-${kind} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function Submit({
  children,
  kind = "primary",
  disabled = false,
}: {
  children: ReactNode;
  kind?: "primary" | "danger" | "normal";
  disabled?: boolean;
}) {
  const { busy, offline, stale } = useDesk();
  return (
    <Action kind={kind} type="submit" disabled={disabled || busy || offline || stale}>
      {busy ? "Saving…" : children}
    </Action>
  );
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ow-empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
export function Check({
  children,
  name,
  checked,
  onChange,
  required = false,
  disabled = false,
}: {
  children: ReactNode;
  name?: string;
  checked?: boolean;
  onChange?: (v: boolean) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="ow-check">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        disabled={disabled}
        required={required}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
      />
      <span>{children}</span>
    </label>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close?: () => void;
}) {
  const { show, busy, error, stale } = useDesk();
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const el = ref.current!;
    const old = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (old instanceof HTMLElement && old.isConnected) old.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="ow-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) (close ?? (() => show(null)))();
      }}
    >
      <div className="ow-dialog-head">
        <h2 id={titleId}>{title}</h2>
        <Action kind="quiet" disabled={busy} onClick={close ?? (() => show(null))}>
          Close
        </Action>
      </div>
      <div className="ow-dialog-body">
        {error && (
          <p role="alert" className="ow-alert">
            {error}
          </p>
        )}
        {stale && <p className="ow-warning">This record changed. Close this dialog and reload it first.</p>}
        {children}
      </div>
    </dialog>
  );
}
export function SegmentToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (next: T) => void;
}) {
  return (
    <div className="ow-segment" role="group" aria-label={label}>
      {options.map(([k, textLabel]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
        >
          {textLabel}
        </button>
      ))}
    </div>
  );
}
export function Choice({
  options,
  label,
  value,
  change,
  empty,
  disabled = false,
}: {
  options: (string | [string, string])[];
  label: string;
  value: string;
  change: (next: string) => void;
  empty?: string;
  disabled?: boolean;
}) {
  const active = options.find((v) => (Array.isArray(v) ? v[0] === value : v === value));
  return (
    <span className="ow-choice">
      <span aria-hidden="true" className="ow-choice-display">
        {Array.isArray(active) ? active[1] : (active ?? empty)}
      </span>
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((entry) => {
          const [k, v] = Array.isArray(entry) ? entry : [entry, entry];
          return (
            <option key={k} value={k}>
              {v}
            </option>
          );
        })}
      </select>
    </span>
  );
}
export function TeamPicker({
  value,
  onChange,
  pm = false,
  label,
  disabled = false,
}: {
  value: string;
  onChange: (id: string) => void;
  pm?: boolean;
  label: string;
  disabled?: boolean;
}) {
  const { w } = useDesk();
  return (
    <Choice
      label={label}
      empty="Unassigned"
      value={value}
      disabled={disabled}
      change={onChange}
      options={w.people
        .filter((u) => u.id === value || (u.active && (!pm || u.role === "pm")))
        .map((u) => [u.id, u.name])}
    />
  );
}
export function Score({ row }: { row: Pick<SummaryRow, "score" | "tier" | "alum"> }) {
  return (
    <span className="ow-score" title={explanations[row.tier]}>
      {row.score === null ? (
        "—"
      ) : (
        <>
          {row.score}
          <span className="ow-meter" aria-hidden="true">
            <span style={{ width: row.score + "%" }} />
          </span>
        </>
      )}
    </span>
  );
}
export function Badge({ stage }: { stage: string }) {
  return (
    <span className="ow-stage" data-stage={stage}>
      {stage}
    </span>
  );
}
export function RowName({ row, tab }: { row: SummaryRow; tab?: RecordTab }) {
  const { open } = useDesk();
  return (
    <button className="ow-name" type="button" onClick={() => open(row.id, tab)}>
      <strong>
        {row.name}
        <span className="ow-go" aria-hidden="true">
          {" "}
          →
        </span>
      </strong>
      <span>{row.domain}</span>
    </button>
  );
}
export function SourceLink({ url, children }: { url: string; children?: ReactNode }) {
  if (!url) return <span className="ow-meta">Source missing</span>;
  const u = URL.canParse(url) ? new URL(url) : null;
  if (!u || !["http:", "https:"].includes(u.protocol))
    return <span className="ow-meta">Invalid source URL</span>;
  return (
    <a className="ow-link" href={url} target="_blank" rel="noreferrer noopener">
      {children ?? u.hostname.replace(/^www\./, "")}
      <span aria-hidden="true"> ↗</span>
    </a>
  );
}
export const text = (data: FormData, k: string) => String(data.get(k) ?? "").trim();
export const whole = (data: FormData, k: string) => Number(text(data, k)) || null;
export function namedUser(w: Workspace, id: string) {
  return w.people.find((p) => p.id === id)?.name ?? "Unassigned";
}
export function roleTitle(w: Workspace) {
  return w.actor.approver
    ? "VP · Approver"
    : w.actor.role === "admin"
      ? "Admin"
      : w.actor.role === "pm"
        ? "Project manager"
        : "VP Consulting";
}
export function ErrorBar() {
  const { error, reload, busy, stale, offline } = useDesk();
  if (!error && !stale && !offline) return null;
  return (
    <div className="ow-alert ow-actions" role="alert">
      <span>
        {offline
          ? "Offline. Your changes have not been saved."
          : stale
            ? "Someone updated this record. Copy your pending changes before reloading."
            : error}
      </span>
      <Action disabled={busy || offline} onClick={() => void reload()}>
        {stale ? "Reload record" : "Retry"}
      </Action>
    </div>
  );
}
