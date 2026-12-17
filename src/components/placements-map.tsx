"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { CITIES, cityByKey } from "@/lib/placement-map/cities";
import {
  FIRST_YEAR, OWN_ENTRY_LIMIT, buildFilters, groupByCity, kindLabels, lastYear, pinMatches, placementKinds, textLimit, toPins, topEmployers,
  type CityGroup, type FilterKey, type Pin, type Placement, type PlacementsMap,
} from "@/lib/placement-map/model";

export type ViewKey = "us" | "michigan" | "world";
export type ViewFrame = { width: number; height: number; positions: Record<string, readonly [number, number]> };
const viewLabels: Record<ViewKey, string> = { us: "United States", michigan: "Michigan", world: "World" };

const field = "field-control mt-2 min-h-11";
const UNCONFIRMED = "Save could not be confirmed. Reload to check before retrying.";

async function post(url: string, payload: unknown): Promise<string | null> {
  try {
    const { response, body } = await fetchJsonWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 15_000, authorizedFetch);
    if (response.ok && body && typeof body === "object" && "ok" in body && body.ok === true) return null;
    return body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : UNCONFIRMED;
  } catch {
    return `${UNCONFIRMED} Your entry is still here.`;
  }
}

type Announce = (message: string) => void;
function useSubmit(onSuccess: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  async function run(url: string, payload: unknown) {
    if (locked.current) return;
    locked.current = true; setPending(true); setError("");
    try {
      const failure = await post(url, payload);
      if (failure) { setError(failure); return; }
      onSuccess();
      router.refresh();
    } finally { locked.current = false; setPending(false); }
  }
  return { pending, error, run };
}

// ---- Map --------------------------------------------------------------------

/** A curve from home that bows away from the straight line, so arcs fan out. */
function arcPath(from: readonly [number, number], to: readonly [number, number]): string {
  const [x1, y1] = from; const [x2, y2] = to;
  const dx = x2 - x1, dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  // Bow to the left of travel, which is upward for most arcs leaving Michigan.
  const bow = Math.min(length * 0.28, 140);
  const nx = dy / (length || 1), ny = -dx / (length || 1);
  const flip = ny > 0 ? -1 : 1;
  return `M${x1} ${y1}Q${(x1 + x2) / 2 + nx * bow * flip} ${(y1 + y2) / 2 + ny * bow * flip} ${x2} ${y2}`;
}

const STAGGER_MS = 70;
const MAX_STAGGER_MS = 1400;
/** Pins closer than this many screen pixels merge into one. */
const MERGE_PX = 30;

export type Selection = { keys: string[]; label: string };
type Cluster = { key: string; label: string; keys: string[]; count: number; at: readonly [number, number] };

/** Greedy merge, biggest city first, so nearby cities share one pin at the
 * biggest one's position ("Detroit +2"). Depends on the rendered width. */
function clusterGroups(groups: CityGroup[], frame: ViewFrame, scale: number): Cluster[] {
  const clusters: Cluster[] = [];
  for (const group of groups) {
    const at = frame.positions[group.cityKey];
    if (!at) continue;
    const near = clusters.find((cluster) => Math.hypot((cluster.at[0] - at[0]) * scale, (cluster.at[1] - at[1]) * scale) < MERGE_PX);
    if (near) { near.keys.push(group.cityKey); near.count += group.pins.length; continue; }
    clusters.push({ key: group.cityKey, label: group.label.split(",")[0], keys: [group.cityKey], count: group.pins.length, at });
  }
  return clusters;
}

function useWidth(ref: RefObject<HTMLElement | null>, fallback: number) {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || fallback));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, fallback]);
  return width;
}

type Box = { x1: number; y1: number; x2: number; y2: number };
const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

function MapStage({ frame, base, groups, homeKey, selected, onSelect, run, label }: {
  frame: ViewFrame; base: ReactNode; groups: CityGroup[]; homeKey: string; selected: Selection | null;
  onSelect: (selection: Selection) => void; run: string; label: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const width = useWidth(stageRef, 800);
  const scale = width / frame.width;
  const home = frame.positions[homeKey];
  const clusters = clusterGroups(groups, frame, scale);
  const most = Math.max(1, ...clusters.map((cluster) => cluster.count));
  const isSelected = (cluster: Cluster) => !!selected && cluster.keys.some((key) => selected.keys.includes(key));
  // Labels in screen pixels, biggest first; a label that would cover another
  // label, the home label or a pin is left off (the list has every city).
  const sizeOf = (cluster: Cluster) => 14 + 14 * Math.sqrt(cluster.count / most);
  const pinBoxes: Box[] = clusters.map((cluster) => {
    const r = sizeOf(cluster) / 2, x = cluster.at[0] * scale, y = cluster.at[1] * scale;
    return { x1: x - r, y1: y - r, x2: x + r, y2: y + r };
  });
  const taken: Box[] = home ? [{ x1: home[0] * scale - 34, y1: home[1] * scale + 6, x2: home[0] * scale + 34, y2: home[1] * scale + 24 }] : [];
  const labels = new Map<string, { text: string; left: boolean }>();
  clusters.forEach((cluster, index) => {
    if (labels.size >= 8 || cluster.key === homeKey) return;
    const text = cluster.keys.length > 1 ? `${cluster.label} +${cluster.keys.length - 1}` : cluster.label;
    const textWidth = text.length * 7 + 4, r = sizeOf(cluster) / 2, x = cluster.at[0] * scale, y = cluster.at[1] * scale;
    for (const left of [x + textWidth + r + 6 > width, x + textWidth + r + 6 <= width]) {
      const box = left ? { x1: x - r - 6 - textWidth, y1: y - 9, x2: x - r - 6, y2: y + 9 } : { x1: x + r + 6, y1: y - 9, x2: x + r + 6 + textWidth, y2: y + 9 };
      if (box.x1 < 0) continue;
      if (taken.some((other) => overlaps(box, other)) || pinBoxes.some((pin, i) => i !== index && overlaps(box, pin))) continue;
      taken.push(box);
      labels.set(cluster.key, { text, left });
      break;
    }
  });
  const stroke = frame.width / 420;
  return (
    <div ref={stageRef} className="pm-stage" style={{ aspectRatio: `${frame.width} / ${frame.height}` }}>
      {base}
      <svg key={run} viewBox={`0 0 ${frame.width} ${frame.height}`} className="pm-layer" aria-hidden="true" focusable="false">
        {home && clusters.map((cluster, index) => cluster.key === homeKey ? null : (
          <path key={cluster.key} d={arcPath(home, cluster.at)} pathLength={1}
            className={`pm-arc${isSelected(cluster) ? " is-selected" : ""}`}
            style={{ strokeWidth: stroke * (isSelected(cluster) ? 2 : 1 + cluster.count / most), animationDelay: `${Math.min(index * STAGGER_MS, MAX_STAGGER_MS)}ms` }} />
        ))}
        {home && <circle cx={home[0]} cy={home[1]} r={frame.width / 60} className="pm-home-ring" />}
      </svg>
      <div key={`${run}-pins`} className="pm-layer">
        {home && <span className="pm-home" style={{ left: `${(home[0] / frame.width) * 100}%`, top: `${(home[1] / frame.height) * 100}%` }}>
          <span className="pm-home-label">Ann Arbor</span>
        </span>}
        {clusters.map((cluster, index) => {
          const size = sizeOf(cluster);
          const tag = labels.get(cluster.key);
          const names = cluster.keys.map((key) => cityByKey(key)?.label ?? key);
          const selection: Selection = { keys: cluster.keys, label: names.length > 1 ? `${names[0]} and nearby` : names[0] };
          return (
            <button key={cluster.key} type="button" onClick={() => onSelect(selection)}
              className={`pm-pin${isSelected(cluster) ? " is-selected" : ""}`}
              aria-pressed={isSelected(cluster)}
              aria-label={`${names.join(", ")}: ${cluster.count} ${cluster.count === 1 ? "person" : "people"}`}
              style={{ left: `${(cluster.at[0] / frame.width) * 100}%`, top: `${(cluster.at[1] / frame.height) * 100}%`, width: size, height: size,
                animationDelay: `${Math.min(index * STAGGER_MS, MAX_STAGGER_MS) + (cluster.key === homeKey ? 0 : 560)}ms` }}>
              {cluster.count > 1 && <span className="pm-pin-count tabular">{cluster.count}</span>}
              {tag && <span className={`pm-pin-label${tag.left ? " is-left" : ""}`}>{tag.text}</span>}
            </button>
          );
        })}
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}

// ---- People and entries ------------------------------------------------------

function RemoveEntry({ id, name, announce }: { id: string; name: string; announce: Announce }) {
  const submit = useSubmit(() => announce(`${name}’s entry was removed from the map.`));
  return <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); void submit.run("/api/member/placements/remove", { id }); }}>
    <button type="submit" className="inline-flex min-h-11 items-center text-sm font-semibold text-danger underline underline-offset-4" aria-disabled={submit.pending}>{submit.pending ? "Removing…" : "Remove"}<span className="sr-only"> entry for {name}</span></button>
    <p role="alert" className="text-xs leading-5 text-danger">{submit.error}</p>
  </form>;
}

function PersonRow({ pin, city, entry, canManageAll, announce }: { pin: Pin; city?: string; entry: Placement | undefined; canManageAll: boolean; announce: Announce }) {
  const headline = [pin.role, pin.employer].filter(Boolean).join(", ");
  return <li className="space-y-1 rounded-xl bg-white p-4">
    <div className="min-w-0">
      <p className="break-words font-semibold text-mecg-navy">{pin.name}{entry?.isMine ? <span className="font-normal text-muted"> · you</span> : null}</p>
      <p className="break-words text-sm">{headline}</p>
      <p className="text-xs text-muted">{pin.detail}{city ? ` · ${city}` : ""}{pin.kind === "ALUMNI" ? " · from the alumni directory" : ""}</p>
    </div>
    {entry && (entry.isMine || canManageAll) && <RemoveEntry id={entry.id} name={pin.name} announce={announce} />}
  </li>;
}

function defaultYear(now = new Date()) {
  // From September on, the next summer is the one people are recruiting for.
  return now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
}

const sortedCities = [...CITIES].sort((a, b) => a.label.localeCompare(b.label));

function PlacementForm({ entry, board, employers, announce, onDone }: {
  entry: Placement | null; board: boolean; employers: string[]; announce: Announce; onDone?: () => void;
}) {
  const id = useId();
  const submit = useSubmit(() => { announce(entry ? "Entry saved." : board ? "Added to the map." : "You’re on the map."); onDone?.(); });
  const years = useMemo(() => Array.from({ length: lastYear() - FIRST_YEAR + 1 }, (_, i) => lastYear() - i), []);
  function send(form: HTMLFormElement) {
    const data = new FormData(form);
    const placement = {
      kind: String(data.get("kind") ?? ""), year: Number(data.get("year")), employer: String(data.get("employer") ?? ""),
      role: String(data.get("role") ?? ""), cityKey: String(data.get("cityKey") ?? ""), personName: board ? String(data.get("personName") ?? "") : "",
    };
    void submit.run("/api/member/placements", { id: entry?.id ?? null, revision: entry?.revision ?? 0, placement });
  }
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); send(event.currentTarget); }}>
    <div className="grid gap-4 sm:grid-cols-2">
      {board && <label htmlFor={`${id}-name`} className="block text-sm font-semibold sm:col-span-2">Their name
        <input id={`${id}-name`} name="personName" required maxLength={textLimit} defaultValue={entry?.name ?? ""} autoComplete="off" className={field} />
      </label>}
      <label htmlFor={`${id}-kind`} className="block text-sm font-semibold">Type
        <select id={`${id}-kind`} name="kind" defaultValue={entry?.kind ?? "INTERNSHIP"} className={field}>
          {placementKinds.map((kind) => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}
        </select>
      </label>
      <label htmlFor={`${id}-year`} className="block text-sm font-semibold">Year
        <select id={`${id}-year`} name="year" defaultValue={entry?.year ?? defaultYear()} className={field}>
          {years.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
        <span className="mt-1 block text-xs font-normal text-muted">The summer of the internship, or the year the job started.</span>
      </label>
      <label htmlFor={`${id}-employer`} className="block text-sm font-semibold">Employer
        <input id={`${id}-employer`} name="employer" required maxLength={textLimit} defaultValue={entry?.employer ?? ""} list={`${id}-employers`} autoComplete="organization" className={field} />
        <datalist id={`${id}-employers`}>{employers.map((name) => <option key={name} value={name} />)}</datalist>
      </label>
      <label htmlFor={`${id}-role`} className="block text-sm font-semibold">Role <span className="font-normal text-muted">(optional)</span>
        <input id={`${id}-role`} name="role" maxLength={textLimit} defaultValue={entry?.role ?? ""} placeholder="e.g. Strategy intern" autoComplete="organization-title" className={field} />
      </label>
      <label htmlFor={`${id}-city`} className="block text-sm font-semibold sm:col-span-2">City
        <select id={`${id}-city`} name="cityKey" required defaultValue={entry?.cityKey ?? ""} className={field}>
          <option value="" disabled>Choose a city</option>
          {sortedCities.map((city) => <option key={city.key} value={city.key}>{city.label}</option>)}
        </select>
        <span className="mt-1 block text-xs font-normal text-muted">Not listed? Pick the nearest city and ask the website maintainer to add yours.</span>
      </label>
    </div>
    <button type="submit" className="button-primary" aria-disabled={submit.pending}>{submit.pending ? "Saving…" : entry ? "Save entry" : board ? "Add to the map" : "Add me to the map"}</button>
    <p role="alert" className="text-sm leading-6 text-danger">{submit.error || ""}</p>
  </form>;
}

function EntryList({ entries, board, employers, announce }: { entries: Placement[]; board: boolean; employers: string[]; announce: Announce }) {
  return <ul className="space-y-3">
    {entries.map((entry) => {
      const name = entry.name ?? "Name not set";
      return <li key={`${entry.id}-${entry.revision}`} className="space-y-3 rounded-xl bg-paper p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words font-semibold text-mecg-navy">{board ? `${name}: ` : ""}{[entry.role, entry.employer].filter(Boolean).join(", ")}</p>
            <p className="text-sm text-muted">{kindLabels[entry.kind]} {entry.year} · {cityByKey(entry.cityKey)?.label ?? "City no longer listed"}</p>
          </div>
          <RemoveEntry id={entry.id} name={name} announce={announce} />
        </div>
        <details className="rounded-xl bg-white p-4 inset-ring inset-ring-line">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Edit<span className="sr-only"> {board ? name : `${entry.employer} ${entry.year}`}</span></summary>
          <div className="mt-4"><PlacementForm entry={entry} board={board} employers={employers} announce={announce} /></div>
        </details>
      </li>;
    })}
  </ul>;
}

function Unavailable() {
  return <section className="rounded-xl bg-warning-wash p-6 text-warning" role="alert">
    <h2 className="text-lg font-semibold">The map is unavailable</h2>
    <p className="mt-2 text-sm leading-6">We couldn’t load the map. Reload to try again. If this is newly installed, ask the website maintainer to finish its database setup. Nothing is shown while access can’t be checked.</p>
  </section>;
}

function Notice({ text, focusRef }: { text: string; focusRef: RefObject<HTMLParagraphElement | null> }) {
  return <p ref={focusRef} tabIndex={-1} role="status" aria-live="polite" className={text ? "text-sm leading-6 text-success" : "sr-only"}>{text}</p>;
}

// ---- Page -------------------------------------------------------------------

export function PlacementsExplorer({ data, frames, homeKey, baseMaps }: {
  data: PlacementsMap | null; frames: Record<ViewKey, ViewFrame>; homeKey: string; baseMaps: Record<ViewKey, ReactNode>;
}) {
  const { pins, unplaced } = useMemo(() => data ? toPins(data) : { pins: [], unplaced: [] }, [data]);
  const filters = useMemo(() => buildFilters(pins), [pins]);
  const [filter, setFilter] = useState<FilterKey>(() => filters[0]?.key ?? "all");
  const [view, setView] = useState<ViewKey>("us");
  const [selected, setSelected] = useState<Selection | null>(null);
  const [allCities, setAllCities] = useState(false);
  const [replays, setReplays] = useState(0);
  const [notice, setNotice] = useState("");
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const announce: Announce = (message) => { setNotice(message); requestAnimationFrame(() => noticeRef.current?.focus()); };

  const activeFilter = filters.some((option) => option.key === filter) ? filter : filters[0]?.key ?? "all";
  const shown = useMemo(() => pins.filter((pin) => pinMatches(pin, activeFilter)), [pins, activeFilter]);
  const groups = useMemo(() => groupByCity(shown), [shown]);
  const frame = frames[view];
  const outside = groups.filter((group) => !frame.positions[group.cityKey]).reduce((sum, group) => sum + group.pins.length, 0);
  const employers = topEmployers(shown);
  const selectedGroups = selected ? groups.filter((group) => selected.keys.includes(group.cityKey)) : [];
  const selectedPins = selectedGroups.flatMap((group) => group.pins);
  const selectedEmployers = topEmployers(selectedPins, 4).map((item) => item.employer);
  const entriesById = new Map((data?.entries ?? []).map((entry) => [entry.id, entry]));
  const knownEmployers = useMemo(() => [...new Set(pins.map((pin) => pin.employer))].sort((a, b) => a.localeCompare(b)), [pins]);

  if (!data) return <Unavailable />;
  const mine = data.entries.filter((entry) => entry.isMine);
  const boardEntries = data.entries.filter((entry) => entry.isBoardEntry);
  const filterLabel = filters.find((option) => option.key === activeFilter)?.label ?? "Everyone";
  const employerCount = new Set(shown.map((pin) => pin.employer.toLowerCase())).size;
  const summary = `${shown.length} ${shown.length === 1 ? "person" : "people"} at ${employerCount} ${employerCount === 1 ? "employer" : "employers"} in ${groups.length} ${groups.length === 1 ? "city" : "cities"}`;

  return <>
    <section aria-labelledby="map-heading" className="pm-panel">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="map-heading" className="text-xl font-semibold text-mecg-navy">{filterLabel}</h2>
          <p className="mt-1 text-sm text-muted" role="status" aria-live="polite">{pins.length === 0 ? "Nobody is on the map yet." : summary}</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Map area">
          {(Object.keys(viewLabels) as ViewKey[]).map((key) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => { setView(key); setReplays((n) => n + 1); }} className="pm-toggle">{viewLabels[key]}</button>
          ))}
          <button type="button" onClick={() => setReplays((n) => n + 1)} className="pm-toggle">Replay</button>
        </div>
      </div>
      {filters.length > 1 && <div className="pm-filters" role="group" aria-label="Who to show">
        {filters.map((option) => (
          <button key={option.key} type="button" aria-pressed={activeFilter === option.key} className="pm-filter"
            onClick={() => { setFilter(option.key); setSelected(null); setReplays((n) => n + 1); }}>
            {option.label} <span className="tabular pm-filter-count">{option.count}</span>
          </button>
        ))}
      </div>}
      <div className="pm-grid">
        <div className="min-w-0 space-y-2">
          <MapStage frame={frame} base={baseMaps[view]} groups={groups} homeKey={homeKey} selected={selected}
            onSelect={(next) => setSelected((current) => current && current.keys.join() === next.keys.join() ? null : next)}
            run={`${view}-${activeFilter}-${replays}`} label={`${summary}. The list beside the map has every city.`} />
          {outside > 0 && <p className="text-sm text-muted">{outside} {outside === 1 ? "person is" : "people are"} outside this area.{" "}
            {view !== "world" && <button type="button" className="font-semibold text-mecg-blue underline underline-offset-4" onClick={() => { setView("world"); setReplays((n) => n + 1); }}>Show the world</button>}</p>}
        </div>
        <aside className="pm-side" aria-label="Details">
          {selected && selectedPins.length > 0 ? <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-mecg-navy">{selected.label}</h3>
                <p className="text-sm text-muted">{selectedPins.length} {selectedPins.length === 1 ? "person" : "people"} · {selectedEmployers.slice(0, 3).join(", ")}{selectedEmployers.length > 3 ? "…" : ""}</p>
              </div>
              <button type="button" className="pm-toggle shrink-0 whitespace-nowrap" onClick={() => setSelected(null)}>All cities</button>
            </div>
            <ul className="space-y-2">{selectedPins.map((pin) => <PersonRow key={pin.id} pin={pin} city={selectedGroups.length > 1 ? cityByKey(pin.cityKey)?.label : undefined} entry={entriesById.get(pin.id)} canManageAll={data.canManageAll} announce={announce} />)}</ul>
          </div> : <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-mecg-navy">Cities</h3>
              {groups.length === 0 ? <p className="mt-2 text-sm text-muted">No one here yet. Add yourself below.</p>
                : <><ul className="mt-2 space-y-1">{(allCities ? groups : groups.slice(0, 8)).map((group) => (
                  <li key={group.cityKey}><button type="button" className="pm-city" onClick={() => setSelected({ keys: [group.cityKey], label: group.label })}>
                    <span className="min-w-0 truncate">{group.label}</span><span className="tabular text-muted">{group.pins.length}</span>
                  </button></li>
                ))}</ul>
                {groups.length > 8 && <button type="button" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-mecg-blue underline underline-offset-4" onClick={() => setAllCities((open) => !open)}>{allCities ? "Show fewer" : `Show all ${groups.length} cities`}</button>}</>}
            </div>
            {employers.length > 0 && <div>
              <h3 className="text-sm font-semibold text-mecg-navy">Top employers</h3>
              <ul className="mt-2 space-y-2">{employers.map(({ employer, count }) => (
                <li key={employer} className="text-sm">
                  <div className="flex justify-between gap-3"><span className="min-w-0 truncate">{employer}</span><span className="tabular text-muted">{count}</span></div>
                  <div className="pm-bar" aria-hidden="true"><span style={{ width: `${(count / employers[0].count) * 100}%` }} /></div>
                </li>
              ))}</ul>
            </div>}
          </div>}
        </aside>
      </div>
      {unplaced.length > 0 && <p className="text-xs leading-5 text-muted">{unplaced.length} alumni directory {unplaced.length === 1 ? "listing has" : "listings have"} a city the map doesn’t recognise, so {unplaced.length === 1 ? "it isn’t" : "they aren’t"} shown.</p>}
    </section>

    <Notice text={notice} focusRef={noticeRef} />

    <section aria-labelledby="mine-heading" className="space-y-4 rounded-xl bg-white p-5 inset-ring inset-ring-line">
      <div>
        <h2 id="mine-heading" className="text-xl font-semibold text-mecg-navy">Your entries</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Add each internship or job: last summer, this summer, a full-time offer. Members and the board see your name, employer, role and city. It is never public. Alumni directory listings show up on the map automatically.</p>
      </div>
      {mine.length > 0 && <EntryList entries={mine} board={false} employers={knownEmployers} announce={announce} />}
      {mine.length < OWN_ENTRY_LIMIT
        ? <details className="rounded-xl bg-paper p-4" open={mine.length === 0}>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">{mine.length ? "Add another" : "Add where you’re working"}</summary>
          <div className="mt-4"><PlacementForm key={`mine-${mine.length}`} entry={null} board={false} employers={knownEmployers} announce={announce} /></div>
        </details>
        : <p className="text-sm text-muted">You have {OWN_ENTRY_LIMIT} entries, the most allowed. Remove an old one to add another.</p>}
    </section>

    {data.canManageAll && <section aria-labelledby="board-heading" className="space-y-4 rounded-xl bg-white p-5 inset-ring inset-ring-line">
      <div>
        <h2 id="board-heading" className="text-xl font-semibold text-mecg-navy">Board entries</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Add someone who hasn’t added themselves, such as a past member without an account. Members see these names. Add people who agreed to be shown. You can remove anyone’s entry from the city list above, but only the member can edit their own.</p>
      </div>
      {boardEntries.length > 0 && <EntryList entries={boardEntries} board employers={knownEmployers} announce={announce} />}
      <details className="rounded-xl bg-paper p-4" open={boardEntries.length === 0}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Add someone</summary>
        <div className="mt-4"><PlacementForm key={`board-${boardEntries.length}`} entry={null} board employers={knownEmployers} announce={announce} /></div>
      </details>
    </section>}
  </>;
}
