"use client";
import {
  lookupStage,
  columns,
  humanStages,
  lines,
  packets,
  stages,
  tiers,
} from "../../../lib/outreach/vocabulary.ts";
import { PacketBatch } from "./packet-batch";
import { FitButton, FitDetail, NextStep, waiting } from "./fit-detail";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Column, SavedView, SummaryRow, Entry } from "../../../lib/outreach/contract.ts";
import type { Line, Packet } from "../../../lib/outreach/policy.ts";
import {
  Action,
  Badge,
  Check,
  Choice,
  Dialog,
  Empty,
  Field,
  RowName,
  Score,
  SegmentToggle,
  Submit,
  TeamPicker,
  text,
  useDesk,
} from "./interface";
import {
  asCsv,
  columnNames,
  defaultView,
  downloadCSV,
  explanations,
  filtered,
  parseCSV,
  resetFilters,
  service,
  value,
} from "./grid-data";

const size = 12;
const scopes = [
  "Tier A",
  "First 150",
  "Research",
  "Reviewed",
  "Approved",
  "Bounced",
  "All candidates",
] as const;
type Scope = (typeof scopes)[number];
function inScope(r: SummaryRow, scope: Scope) {
  switch (scope) {
    case "Tier A":
      return r.tier === "A" && r.stage === "Review";
    case "First 150":
      return !!r.reviewOrder && r.stage === "Review" && r.tier !== "X" && r.tier !== "Community";
    case "Research":
      return r.tier === "H" && r.stage === "Review";
    case "Reviewed":
      return !!r.reviewed && r.stage === "Review";
    case "Approved":
      return r.stage === "Approved";
    case "Bounced":
      return r.stage === "Bounced";
    default:
      return (
        ["Review", "Approved", "Bounced", "Closed"].includes(r.stage) && !["X", "Community"].includes(r.tier)
      );
  }
}
export function StagePicker({ row }: { row: SummaryRow }) {
  const { w, busy, save } = useDesk();
  if (!["Replied", ...humanStages].includes(row.stage) || (w.actor.role === "pm" && row.pm !== w.actor.id))
    return <Badge stage={row.stage} />;
  return (
    <Choice
      options={Array.from(new Set([row.stage, ...humanStages]))}
      label={"Stage for " + row.name}
      value={row.stage}
      disabled={busy}
      change={(next) =>
        void save(
          { op: "stage", id: row.id, version: row.version, stage: next as (typeof humanStages)[number] },
          "Stage saved",
        )
      }
    />
  );
}
function Cell({
  row,
  k,
  review,
  inlineEdit = false,
}: {
  row: SummaryRow;
  k: Column;
  review: boolean;
  inlineEdit?: boolean;
}) {
  const { w, save, busy } = useDesk();
  const leaders = w.actor.role !== "pm",
    ref = { id: row.id, version: row.version };
  if (k === "company")
    return (
      <div className="ow-co-name">
        <RowName row={row} tab={review ? "Sequence" : "Evidence"} />
        {!!row.reviewOrder && row.tier === "H" && <small>Research priority {row.reviewOrder}</small>}
        {waiting(row) && !review && <NextStep row={row} />}
      </div>
    );
  if (k === "tier")
    return (
      <span title={explanations[row.tier]} className="ow-tier">
        {row.tier}
        {row.alum && <small>Alum</small>}
      </span>
    );
  if (k === "score") return <Score row={row} />;
  if (k === "stage") return inlineEdit ? <StagePicker row={row} /> : <Badge stage={row.stage} />;
  if (k === "next" && review) return <NextStep row={row} />;
  if (leaders && inlineEdit) {
    if (k === "pm" || k === "owner")
      return (
        <TeamPicker
          value={row[k]}
          pm={k === "pm"}
          label={columnNames[k] + " for " + row.name}
          disabled={busy}
          onChange={(next) => void save({ op: "edit", ...ref, choices: { [k]: next } }, "Assignment saved")}
        />
      );
    if (row.stage === "Review" && !row.enrollment) {
      if (k === "service")
        return (
          <Choice
            disabled={busy}
            label={"Service for " + row.name}
            value={row.service ?? ""}
            empty="Unclassified"
            options={lines.map((line) => [line, service(w, line)])}
            change={(line) =>
              void save(
                { op: "edit", ...ref, research: { service: line ? (line as Line) : null } },
                "Service saved and locked",
              )
            }
          />
        );
      if (k === "packet")
        return (
          <Choice
            disabled={busy}
            label={"Packet for " + row.name}
            value={row.packet ?? ""}
            empty="Match service"
            options={[...packets]}
            change={(next) =>
              void save(
                { op: "edit", ...ref, choices: { packet: next ? (next as Packet) : null } },
                "Packet choice saved",
              )
            }
          />
        );
    }
  }
  return <span>{value(w, row, k)}</span>;
}
const widths: Record<Column, number> = {
  company: 14,
  stage: 8,
  tier: 5,
  score: 6.5,
  service: 13,
  owner: 11,
  pm: 11,
  packet: 14,
  status: 9,
  next: 10,
  source: 6,
  updated: 10,
};
function Selection({ rows }: { rows: SummaryRow[] }) {
  const { w, selected, select, show, page } = useDesk();
  if (!selected.size) return null;
  const hidden = selected.size - rows.filter((r) => selected.has(r.id)).length;
  const chosen = w.rows.filter((r) => selected.has(r.id));
  return (
    <div className="ow-selection">
      <p>
        <strong>{selected.size} selected</strong>
        {hidden > 0 ? " · " + hidden + " outside this view" : ""}
      </p>
      <div className="ow-actions">
        <Action onClick={() => show("bulk")}>Bulk edit</Action>
        {w.actor.role !== "pm" && <Action onClick={() => show("packetBatch")}>Prepare packets</Action>}
        {w.actor.approver && page === "Review" && (
          <>
            {chosen.some((r) => !r.verified) && (
              <Action onClick={() => show("lookup")}>Approve lookups</Action>
            )}
            <Action kind="primary" onClick={() => show("batch")}>
              Review batch
            </Action>
          </>
        )}
        <Action kind="quiet" onClick={() => select(new Set())}>
          Clear selection
        </Action>
      </div>
    </div>
  );
}
function direction(v: SavedView, k: Column) {
  return v.sort === k ? (v.ascending ? "ascending" : "descending") : "none";
}
export function Pipeline() {
  const { w, page, selected, select, view, setView, show, navigate } = useDesk();
  const review = page === "Review";
  const [inlineEdit, setInlineEdit] = useState(false);
  const [scope, setScope] = useState<Scope>(() =>
    w.rows.some((r) => inScope(r, "Tier A"))
      ? "Tier A"
      : w.rows.some((r) => inScope(r, "First 150"))
        ? "First 150"
        : w.rows.some((r) => inScope(r, "Research"))
          ? "Research"
          : "All candidates",
  );
  const [index, setIndex] = useState(0);
  const [expanded, reveal] = useState("");
  function toggleFit(id: string) {
    const prior = expanded;
    reveal(id);
    if (!id)
      requestAnimationFrame(() =>
        tableRef.current
          ?.querySelector<HTMLButtonElement>(`[data-row="${prior}"] .ow-fit`)
          ?.focus({ preventScroll: true }),
      );
  }
  const leaders = w.actor.role !== "pm";
  const source = useMemo(
    () => (review ? w.rows.filter((r) => inScope(r, scope)) : w.rows),
    [review, scope, w.rows],
  );
  const rows = useMemo(() => filtered(w, source, view), [w, source, view]);
  const latest = Math.max(0, Math.ceil(rows.length / size) - 1),
    current = Math.min(latest, index),
    start = current * size;
  const slice = rows.slice(start, start + size);
  const visible: Column[] = review ? ["company", "tier", "score", "service", "status", "next"] : view.columns;
  const all = slice.length > 0 && slice.every((r) => selected.has(r.id));
  const some = slice.some((r) => selected.has(r.id));
  const tableRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const needed = visible.reduce((sum, k) => sum + widths[k], leaders ? 3.5 : 0);
  useEffect(() => {
    const node = tableRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([item]) =>
      setNarrow(
        item.contentRect.width <
          needed * Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
      ),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [needed, rows.length]);
  const activeFilters = Object.values(view.filters).filter(Boolean).length;
  function setSort(k: Column) {
    setIndex(0);
    setView({
      ...view,
      sort: k,
      ascending: view.sort === k ? !view.ascending : k !== "score" && k !== "updated",
    });
  }
  function toggle(items: SummaryRow[], on: boolean) {
    const next = new Set(selected);
    for (const r of items) {
      if (on) next.add(r.id);
      else next.delete(r.id);
    }
    select(next);
  }
  function reset() {
    setIndex(0);
    setView(resetFilters(view));
  }
  function changePage(number: number) {
    setIndex(number);
    tableRef.current?.scrollIntoView({ block: "start" });
    tableRef.current?.focus({ preventScroll: true });
  }
  return (
    <section className="ow-section">
      <div className="ow-heading ow-title ow-grid-title">
        <div>
          <h2>
            {review ? "Review queue" : "Companies"}{" "}
            <span className="ow-total">{rows.length.toLocaleString("en-US")}</span>
          </h2>
          {review ? (
            <p className="ow-meta">Open a company to check the evidence, packet and three emails.</p>
          ) : (
            (view.name !== defaultView.name || rows.length !== w.rows.length) && (
              <p className="ow-meta ow-current-view">
                {view.name}
                {rows.length !== w.rows.length ? ` · ${w.rows.length.toLocaleString("en-US")} total` : ""}
              </p>
            )
          )}
        </div>
        <div className="ow-actions">
          {!review && (
            <SegmentToggle
              label="Company layout"
              value="Pipeline"
              options={[
                ["Pipeline", "List"],
                ["Board", "Board"],
              ]}
              onChange={(next) => navigate(next)}
            />
          )}
          {!review && leaders && (
            <Action className="ow-desktop-only" onClick={() => show("import")}>
              Import CSV
            </Action>
          )}
          {!review && (
            <Action kind="primary" onClick={() => show("add")}>
              <span aria-hidden="true">＋</span> Add<span className="ow-long-label">company</span>
            </Action>
          )}
          {review && (
            <Choice
              value={scope}
              label="Review queue"
              change={(v) => {
                setIndex(0);
                setScope(v as Scope);
              }}
              options={scopes.map((s) => [s, s + " (" + w.rows.filter((r) => inScope(r, s)).length + ")"])}
            />
          )}
        </div>
      </div>
      <div className="ow-toolbar">
        <label className="ow-search">
          <span className="ow-visually-hidden">Search pipeline</span>
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            aria-keyshortcuts="/"
            placeholder="Find a company"
            value={view.query}
            onChange={(e) => {
              setView({ ...view, query: e.target.value });
              setIndex(0);
            }}
          />
        </label>
        <Action className="ow-toolbar-menu" onClick={() => show("tools")}>
          Options{activeFilters ? " (" + activeFilters + ")" : ""}
        </Action>
        <div className="ow-actions ow-toolbar-full">
          <Action onClick={() => show("filters")}>
            Filters{activeFilters ? " (" + activeFilters + ")" : ""}
          </Action>
          {!review && (
            <>
              <Action onClick={() => show("columns")}>Columns</Action>
              <Action onClick={() => show("views")}>Saved views</Action>
            </>
          )}
          {leaders && !narrow && (
            <Action
              kind={inlineEdit ? "primary" : "quiet"}
              aria-pressed={inlineEdit}
              onClick={() => setInlineEdit((v) => !v)}
            >
              {inlineEdit ? "Done editing" : "Quick edit"}
            </Action>
          )}
          <Action kind="quiet" disabled={!rows.length} onClick={() => downloadCSV(asCsv(w, rows, visible))}>
            Export CSV
          </Action>
        </div>
      </div>
      {!!activeFilters && (
        <div className="ow-actions ow-summary">
          <span>
            {Object.entries(view.filters)
              .filter(([, v]) => v)
              .map(
                ([k, v]) =>
                  k +
                  " · " +
                  (k === "service" ? service(w, v as Line) : (w.people.find((p) => p.id === v)?.name ?? v)),
              )
              .join(" / ")}
          </span>
          <Action kind="quiet" onClick={reset}>
            Clear filters
          </Action>
        </div>
      )}
      {leaders && <Selection rows={rows} />}
      <div ref={tableRef} className={"ow-table-wrap" + (narrow ? " ow-narrow" : "")} tabIndex={-1}>
        {!rows.length ? (
          <Empty
            title={
              activeFilters || view.query
                ? "No companies match this search"
                : review
                  ? "This queue is clear"
                  : "Start the pipeline"
            }
            action={
              activeFilters || view.query ? (
                <Action onClick={reset}>Clear filters</Action>
              ) : review ? (
                <Action onClick={() => setScope("All candidates")}>View all candidates</Action>
              ) : (
                <Action onClick={() => show("add")}>Add company</Action>
              )
            }
          >
            {review
              ? "Change the queue or review a company from the pipeline."
              : "Add a company by hand or import a CSV."}
          </Empty>
        ) : (
          <>
            {narrow && (
              <details className="ow-mobile-sort ow-tablet-sort">
                <summary>
                  Sort by {columnNames[view.sort].toLowerCase()} {view.ascending ? "↑" : "↓"}
                </summary>
                <div className="ow-actions">
                  <Choice
                    label="Sort companies"
                    value={view.sort}
                    change={(k) => setSort(k as Column)}
                    options={visible.map((k) => [k, columnNames[k]])}
                  />
                  <Action onClick={() => setSort(view.sort)}>
                    {view.ascending ? "Ascending ↑" : "Descending ↓"}
                  </Action>
                  {leaders && (
                    <Check checked={all} onChange={(v) => toggle(slice, v)}>
                      Select page
                    </Check>
                  )}
                </div>
              </details>
            )}
            {narrow && (
              <div className="ow-compact-list">
                {slice.map((r) => (
                  <article
                    key={r.id}
                    data-row={r.id}
                    data-expanded={expanded === r.id || undefined}
                    data-selected={selected.has(r.id) || undefined}
                    data-action={waiting(r) || undefined}
                  >
                    <div className="ow-compact-name">
                      <RowName row={r} tab="Evidence" />
                      {leaders && (
                        <label className="ow-compact-select">
                          <input
                            type="checkbox"
                            aria-label={"Select " + r.name}
                            checked={selected.has(r.id)}
                            onChange={(e) => toggle([r], e.target.checked)}
                          />
                        </label>
                      )}
                    </div>
                    <div className="ow-row-priority">
                      {visible.includes("stage") && <Badge stage={r.stage} />}
                      {visible.includes("tier") && (
                        <span>
                          {["A", "B", "C"].includes(r.tier) ? "Tier " + r.tier : explanations[r.tier]}
                        </span>
                      )}
                      {visible.includes("score") && (
                        <FitButton row={r} toggle={toggleFit} expanded={expanded} compact />
                      )}
                      {r.alum && <span>U-M alum</span>}
                    </div>
                    {visible.includes("service") && <p className="ow-meta">{service(w, r.service)}</p>}
                    <div className="ow-compact-bottom">
                      <NextStep row={r} />
                      <details>
                        <summary>{!review && leaders ? "Edit row" : "Details"}</summary>
                        <div className="ow-form">
                          {visible
                            .filter(
                              (k) => !["company", "score", "tier"].includes(k) && (!review || k !== "next"),
                            )
                            .map((k) => (
                              <div key={k} className="ow-field">
                                <span>{columnNames[k]}</span>
                                <Cell row={r} k={k} review={review} inlineEdit={!review && leaders} />
                              </div>
                            ))}
                        </div>
                      </details>
                    </div>
                    {expanded === r.id && (
                      <FitDetail key={r.id + r.version} row={r} close={() => toggleFit("")} />
                    )}
                  </article>
                ))}
              </div>
            )}
            {!narrow && (
              <table className="ow-grid" aria-label={review ? "Review candidates" : "Company pipeline"}>
                <colgroup>
                  {leaders && <col style={{ width: "3.5rem" }} />}
                  {visible.map((k) => (
                    <col key={k} style={{ width: k === "company" ? undefined : widths[k] + "rem" }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {leaders && (
                      <th className="ow-select-cell">
                        <input
                          aria-label="Select visible page"
                          type="checkbox"
                          ref={(el) => {
                            if (el) el.indeterminate = some && !all;
                          }}
                          checked={all}
                          onChange={(e) => toggle(slice, e.target.checked)}
                        />
                      </th>
                    )}
                    {visible.map((k) => (
                      <th key={k} scope="col" data-field={k} aria-sort={direction(view, k)}>
                        <button type="button" onClick={() => setSort(k)}>
                          {review && k === "next" ? "Next step" : columnNames[k]}
                          {view.sort === k && <span aria-hidden="true">{view.ascending ? " ↑" : " ↓"}</span>}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slice.map((row) => (
                    <Fragment key={row.id}>
                      <tr
                        data-row={row.id}
                        data-expanded={expanded === row.id || undefined}
                        data-selected={selected.has(row.id) || undefined}
                        data-action={waiting(row) || undefined}
                      >
                        {leaders && (
                          <td className="ow-select-cell">
                            <label>
                              <input
                                type="checkbox"
                                aria-label={"Select " + row.name}
                                checked={selected.has(row.id)}
                                onChange={(e) => toggle([row], e.target.checked)}
                              />
                            </label>
                          </td>
                        )}
                        {visible.map((k) => (
                          <td
                            key={k}
                            data-field={k}
                            data-label={review && k === "next" ? "Next step" : columnNames[k]}
                          >
                            {k === "score" ? (
                              <FitButton row={row} expanded={expanded} toggle={toggleFit} />
                            ) : (
                              <Cell row={row} k={k} review={review} inlineEdit={inlineEdit} />
                            )}
                          </td>
                        ))}
                      </tr>
                      {expanded === row.id && (
                        <tr className="ow-fit-row">
                          <td colSpan={visible.length + (leaders ? 1 : 0)}>
                            <FitDetail key={row.id + row.version} row={row} close={() => toggleFit("")} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
            <div className="ow-pagination">
              <p>
                {start + 1}–{start + slice.length} of {rows.length.toLocaleString("en-US")}
              </p>
              {latest > 0 && (
                <div className="ow-actions">
                  <Action disabled={!current} onClick={() => changePage(current - 1)}>
                    Previous
                  </Action>
                  <Action disabled={current === latest} onClick={() => changePage(current + 1)}>
                    Next
                  </Action>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function FilterDialog() {
  const { view, setView, show, w } = useDesk();
  const [filters, setFilters] = useState(view.filters);
  const people = w.people.filter((p) => p.active);
  const options: Record<keyof SavedView["filters"], (string | [string, string])[]> = {
    stage: [...stages],
    tier: tiers.map((t) => [t, t + " · " + explanations[t]]),
    service: [...lines.map((l): [string, string] => [l, service(w, l)]), ["unassigned", "Unclassified"]],
    pm: [
      ["unassigned", "Unassigned"],
      ...people.filter((u) => u.role === "pm").map((u): [string, string] => [u.id, u.name]),
    ],
    owner: [["unassigned", "Unassigned"], ...people.map((u): [string, string] => [u.id, u.name])],
    origin: ["manual", "engine", "import", ...(w.test ? ["synthetic"] : [])],
  };
  return (
    <Dialog title="Filters">
      <form
        className="ow-form"
        onSubmit={(e) => {
          e.preventDefault();
          setView({ ...view, filters });
          show(null);
        }}
      >
        {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
          <Field key={k} label={k === "origin" ? "Source" : columnNames[k]}>
            <Choice
              label={"Filter " + k}
              value={filters[k] ?? ""}
              empty="All"
              options={options[k]}
              change={(v) => setFilters({ ...filters, [k]: v })}
            />
          </Field>
        ))}
        <div className="ow-actions ow-wide">
          <Submit>Apply filters</Submit>
          <Action onClick={() => setFilters({})}>Clear all</Action>
        </div>
      </form>
    </Dialog>
  );
}
function ColumnsDialog() {
  const { view, setView, show } = useDesk();
  const [keys, setKeys] = useState(view.columns);
  const order = [...keys, ...columns.filter((k) => !keys.includes(k))];
  function shift(index: number, step: number) {
    const next = [...keys];
    next.splice(index + step, 0, ...next.splice(index, 1));
    setKeys(next);
  }
  return (
    <Dialog title="Choose columns">
      <p>Company stays visible. Move any selected column up or down.</p>
      <div className="ow-lines">
        {order.map((k, i) => (
          <div key={k} className="ow-line">
            <Check
              disabled={k === "company"}
              checked={keys.includes(k)}
              onChange={(on) => setKeys(on ? [...keys, k] : keys.filter((a) => a !== k))}
            >
              {columnNames[k]}
            </Check>
            {keys.includes(k) && (
              <div className="ow-actions">
                <Action
                  disabled={!i}
                  aria-label={"Move " + columnNames[k] + " up"}
                  onClick={() => shift(i, -1)}
                >
                  ↑
                </Action>
                <Action
                  disabled={i === keys.length - 1}
                  aria-label={"Move " + columnNames[k] + " down"}
                  onClick={() => shift(i, 1)}
                >
                  ↓
                </Action>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="ow-actions">
        <Action
          kind="primary"
          onClick={() => {
            setView({ ...view, columns: keys });
            show(null);
          }}
        >
          Apply columns
        </Action>
        <Action onClick={() => setKeys(defaultView.columns)}>Use defaults</Action>
      </div>
    </Dialog>
  );
}
function SavedViews() {
  const { w, view, show, setView, save } = useDesk();
  const use = (v: SavedView) => {
    setView(v);
    show(null);
  };
  return (
    <Dialog title="Your saved views">
      <div className="ow-lines">
        <div className="ow-line">
          <Action kind="quiet" onClick={() => use(defaultView)}>
            All companies
          </Action>
        </div>
        {w.views.map((v) => (
          <div key={v.name} className="ow-line">
            <Action kind="quiet" onClick={() => use(v)}>
              {v.name}
            </Action>
            <Action
              onClick={() => void save({ op: "view", views: w.views.filter((x) => x !== v) }, "View removed")}
            >
              Remove
            </Action>
          </div>
        ))}
      </div>
      <form
        className="ow-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const name = text(new FormData(e.currentTarget), "name");
          const next = { ...view, name };
          void save({ op: "view", views: [...w.views, next] }, "View saved", () => setView(next));
        }}
      >
        <Field label="Name this view" hint="Includes your current search, filters, sort and column order.">
          <input name="name" maxLength={48} required />
        </Field>
        <Submit>Save current view</Submit>
      </form>
    </Dialog>
  );
}

export function ContactForm() {
  return (
    <>
      <Field label="First name">
        <input name="first" autoComplete="off" required />
      </Field>
      <Field label="Last name">
        <input name="last" autoComplete="off" required />
      </Field>
      <Field label="Title">
        <input name="title" required />
      </Field>
      <Field label="Work email">
        <input name="address" type="email" autoComplete="off" required />
      </Field>
      <Field label="Local time zone" hint="Use a city zone such as America/Detroit.">
        <input required name="zone" list="ow-time-zones" />
      </Field>
      <Field label="Alumni evidence" hint="Leave blank unless confirmed.">
        <input name="alumReference" />
      </Field>
    </>
  );
}
export function contactFrom(form: FormData, domain: string) {
  return {
    first: text(form, "first"),
    last: text(form, "last"),
    title: text(form, "title"),
    address: text(form, "address"),
    employer: domain,
    zone: text(form, "zone"),
    alumReference: text(form, "alumReference"),
  };
}
function NewLead() {
  const { save, w } = useDesk();
  const [person, setPerson] = useState(false);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      domain = text(f, "domain");
    const lead: Entry = {
      name: text(f, "name"),
      domain,
      parent: text(f, "parent") || undefined,
      research: {
        website: text(f, "website"),
        warmReference: text(f, "warm"),
        service: (text(f, "service") || null) as Line | null,
        trigger: text(f, "trigger"),
      },
      ...(person ? { contact: contactFrom(f, domain) } : {}),
    };
    void save(
      { op: "add", entries: [lead], csv: false },
      "Company checked for duplicates and added to review",
    );
  }
  return (
    <Dialog title="Add a company">
      <form onSubmit={submit} className="ow-form">
        <Field label="Company name">
          <input name="name" required maxLength={120} />
        </Field>
        <Field label="Domain" hint="Use the company’s own domain.">
          <input name="domain" placeholder="company.example" required />
        </Field>
        <Field label="Parent domain" hint="If the company is a subsidiary.">
          <input name="parent" />
        </Field>
        <Field label="Company website">
          <input type="url" name="website" />
        </Field>
        <Field label="Possible service">
          <select name="service">
            <option value="">Choose during review</option>
            {lines.map((l) => (
              <option key={l} value={l}>
                {service(w, l)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Introduction reference">
          <input name="warm" />
        </Field>
        <Field label="What made this company worth a look?" wide>
          <textarea name="trigger" maxLength={500} />
        </Field>
        <div className="ow-wide">
          <Check checked={person} onChange={setPerson}>
            Add an unverified contact
          </Check>
        </div>
        {person && <ContactForm />}
        <p className="ow-meta ow-wide">
          Manual entries start in review. Apollo verification and approval are still required.
        </p>
        <Submit>Add to review</Submit>
      </form>
    </Dialog>
  );
}
function Importer() {
  const { save } = useDesk();
  const [preview, setPreview] = useState<Entry[]>([]),
    [problem, setProblem] = useState("");
  return (
    <Dialog title="Import companies">
      <p>
        CSV files need a header row with <strong>name</strong> and <strong>domain</strong>. Import up to 200
        companies at a time.
      </p>
      <details>
        <summary>Other accepted columns</summary>
        <p>parent, website, service, sector, trigger, source, quote, idea, intro</p>
        <p>Service codes are product, data, automation, operations and diligence.</p>
        <p>To add one unverified contact per company, include first, last, title, email and zone.</p>
      </details>
      <Field label="Private CSV">
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            setPreview([]);
            setProblem("");
            const file = e.currentTarget.files?.[0];
            if (!file) return;
            try {
              if (file.size > 500000) throw Error("Choose a CSV under 500 KB.");
              setPreview(parseCSV(await file.text()));
            } catch (error) {
              setProblem(error instanceof Error ? error.message : "Check this CSV.");
            }
          }}
        />
      </Field>
      {problem && (
        <p role="alert" className="ow-alert">
          {problem}
        </p>
      )}
      {preview.length > 0 && (
        <>
          <p>Review {preview.length} rows. Existing companies are retained and duplicate matches logged.</p>
          <ul className="ow-list ow-scroll">
            {preview.map((r, i) => (
              <li key={i}>
                {r.name} · {r.domain}
              </li>
            ))}
          </ul>
          <Action
            kind="primary"
            onClick={() =>
              void save(
                { op: "add", entries: preview, csv: true },
                "CSV processed. Check merge history for duplicates.",
              )
            }
          >
            Import {preview.length} rows
          </Action>
        </>
      )}
    </Dialog>
  );
}

function Chosen() {
  const { panel, w, selected, select, save } = useDesk();
  const [owner, setOwner] = useState(""),
    [pm, setPm] = useState(""),
    [packet, setPacket] = useState("");
  const [changes, setChanges] = useState<Set<string>>(new Set());
  const rows = w.rows.filter((r) => selected.has(r.id));
  const batch = panel === "batch",
    lookup = panel === "lookup";
  const max = batch ? 20 : lookup ? 150 : 200;
  const problem =
    rows.length > max
      ? `Choose no more than ${max} companies.`
      : !rows.length
        ? "Select a company first."
        : batch && rows.some((r) => !r.reviewed || r.stage !== "Review")
          ? "Every company must have a current individual review. Open each missing preview."
          : lookup && rows.some((r) => !["C", "H"].includes(r.tier) || r.verified || !lookupStage(r))
            ? "Choose companies that still need a verified contact. A held company may be missing only its headcount."
            : !batch && !lookup && !changes.size
              ? "Choose a field to change."
              : "";
  const apply = (k: string, next: string) => {
    setChanges((old) => new Set(old).add(k));
    if (k === "pm") setPm(next);
    else if (k === "owner") setOwner(next);
    else setPacket(next);
  };
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (problem) return;
    const refs = rows.map(({ id, version }) => ({ id, version }));
    const clear = () => select(new Set());
    if (batch)
      void save(
        { op: "approve", items: rows.map((r) => ({ id: r.id, version: r.version, receipt: r.reviewed! })) },
        "Sequences approved. Delivery permissions are separate.",
        clear,
      );
    else if (lookup)
      void save(
        { op: "enrich", rows: refs, maxCredits: Number(text(new FormData(e.currentTarget), "limit")) },
        "Lookup request recorded",
        clear,
      );
    else
      void save(
        {
          op: "bulk",
          rows: refs,
          patch: {
            ...(changes.has("owner") ? { owner } : {}),
            ...(changes.has("pm") ? { pm } : {}),
            ...(changes.has("packet") ? { packet: (packet || null) as Packet | null } : {}),
          },
        },
        "Bulk edit saved",
        clear,
      );
  }
  return (
    <Dialog
      title={
        batch ? "Approve reviewed sequences" : lookup ? "Authorize contact lookup" : "Edit selected companies"
      }
    >
      <p>{rows.length} companies, including selections outside the current view.</p>
      <ul className="ow-list ow-scroll">
        {rows.map((r) => (
          <li key={r.id}>
            {r.name} · {batch ? (r.reviewed ? "Reviewed" : "Preview required") : r.domain}
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="ow-stack">
        {lookup ? (
          <>
            <p>
              Apollo may charge credits for organization and person lookups. This action does not enroll
              anyone.
            </p>
            <Field label="Maximum credits for this batch">
              <input type="number" name="limit" min={1} max={3000} required />
            </Field>
          </>
        ) : batch ? (
          <Check required>I reviewed every recipient, all three emails and the personalized packets.</Check>
        ) : (
          <>
            <Field label="Owner">
              <TeamPicker value={owner} label="Bulk owner" onChange={(v) => apply("owner", v)} />
            </Field>
            <Field label="PM">
              <TeamPicker value={pm} label="Bulk project manager" pm onChange={(v) => apply("pm", v)} />
            </Field>
            <Field label="Packet">
              <Choice
                value={packet}
                label="Bulk packet"
                options={[...packets]}
                empty="Match service"
                change={(v) => apply("packet", v)}
              />
            </Field>
            <p className="ow-meta">
              {changes.size
                ? "Changing " + [...changes].join(", ") + ". Changes can invalidate existing approvals."
                : "Untouched fields will be kept."}
            </p>
          </>
        )}
        {problem && <p className="ow-warning">{problem}</p>}
        <Submit disabled={!!problem}>
          {batch ? "Approve " + rows.length + " sequences" : lookup ? "Approve lookups" : "Apply changes"}
        </Submit>
      </form>
    </Dialog>
  );
}
export function GridDialog() {
  const { panel, w, show, view, page, setView, selected, select } = useDesk();
  switch (panel) {
    case "tools":
      return (
        <Dialog title="List options">
          <Field label="Sort by">
            <Choice
              label="Sort in list options"
              options={(page === "Review"
                ? (["company", "tier", "score", "service", "status", "next"] as Column[])
                : view.columns
              ).map((k) => [k, columnNames[k]])}
              value={view.sort}
              change={(column) =>
                setView({
                  ...view,
                  sort: column as Column,
                  ascending: column !== "score" && column !== "updated",
                })
              }
            />
          </Field>
          <Action onClick={() => setView({ ...view, ascending: !view.ascending })}>
            {view.ascending ? "Ascending ↑" : "Descending ↓"}
          </Action>
          {w.actor.role !== "pm" && !!selected.size && (
            <Action onClick={() => select(new Set())}>Clear selection ({selected.size})</Action>
          )}
          <Action onClick={() => show("filters")}>Filter companies</Action>
          {page !== "Review" && (
            <>
              <Action onClick={() => show("columns")}>Choose columns</Action>
              <Action onClick={() => show("views")}>Saved views</Action>
              {w.actor.role !== "pm" && <Action onClick={() => show("import")}>Import CSV</Action>}
            </>
          )}
          <Action onClick={() => downloadCSV(asCsv(w, filtered(w, w.rows, view), view.columns))}>
            Export filtered pipeline
          </Action>
        </Dialog>
      );
    case "packetBatch":
      return <PacketBatch />;
    case "filters":
      return <FilterDialog />;
    case "columns":
      return <ColumnsDialog />;
    case "views":
      return <SavedViews />;
    case "add":
      return <NewLead />;
    case "import":
      return <Importer />;
    case "bulk":
    case "batch":
    case "lookup":
      return <Chosen />;
    default:
      return null;
  }
}
