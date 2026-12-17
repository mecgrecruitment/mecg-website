// Placements map. The database functions in
// 20261217200000_member_placements_map.sql are the authority; these checks
// mirror them so a bad form fails before a round trip, and parse responses so
// a malformed read shows the unavailable state instead of guesses.
import { cityByKey, matchCity } from "./cities.ts";

export const placementKinds = ["INTERNSHIP", "FULL_TIME"] as const;
export type PlacementKind = typeof placementKinds[number];
export const kindLabels: Record<PlacementKind, string> = { INTERNSHIP: "Internship", FULL_TIME: "Full-time" };
export const FIRST_YEAR = 2015;
export const textLimit = 120;
export const OWN_ENTRY_LIMIT = 12;

export type PlacementInput = {
  kind: PlacementKind;
  year: number;
  employer: string;
  role: string;
  cityKey: string;
  /** Empty for the caller's own entry; a name for a board entry. */
  personName: string;
};

export type Placement = Omit<PlacementInput, "personName"> & {
  id: string;
  isMine: boolean;
  isBoardEntry: boolean;
  name: string | null;
  revision: number;
  updatedAt: string;
};
export type AlumniPin = { id: string; name: string | null; employer: string; role: string; location: string; gradTerm: string };
export type PlacementsMap = { canManageAll: boolean; entries: Placement[]; alumni: AlumniPin[] };

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function lastYear(now = new Date()): number {
  return now.getFullYear() + 2;
}

export function parsePlacementInput(input: unknown, now = new Date()): Parsed<PlacementInput> {
  const keys = ["kind", "year", "employer", "role", "cityKey", "personName"];
  if (!isObject(input) || Object.keys(input).length !== keys.length || !keys.every((key) => key in input)) return { ok: false, error: "Invalid placement form." };
  const { kind, year } = input;
  if (typeof kind !== "string" || !(placementKinds as readonly string[]).includes(kind)) return { ok: false, error: "Choose internship or full-time." };
  if (typeof year !== "number" || !Number.isInteger(year) || year < FIRST_YEAR || year > lastYear(now)) return { ok: false, error: `Choose a year from ${FIRST_YEAR} to ${lastYear(now)}.` };
  const text: Record<"employer" | "role" | "cityKey" | "personName", string> = { employer: "", role: "", cityKey: "", personName: "" };
  for (const key of ["employer", "role", "cityKey", "personName"] as const) {
    const raw = input[key];
    if (typeof raw !== "string") return { ok: false, error: "Invalid placement form." };
    text[key] = raw.trim();
    if (text[key].length > textLimit) return { ok: false, error: "Shorten the longer fields to 120 characters." };
  }
  if (!text.employer) return { ok: false, error: "Add the employer." };
  if (!cityByKey(text.cityKey)) return { ok: false, error: "Choose a city from the list." };
  return { ok: true, value: { kind: kind as PlacementKind, year, ...text } };
}

function str(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid placements response");
  return value;
}

function parsePlacement(value: unknown): Placement {
  if (!isObject(value)) throw new Error("Invalid placements response");
  const { isMine, isBoardEntry, name, kind, year, revision } = value;
  if (typeof isMine !== "boolean" || typeof isBoardEntry !== "boolean") throw new Error("Invalid placements response");
  if (name !== null && typeof name !== "string") throw new Error("Invalid placements response");
  if (typeof kind !== "string" || !(placementKinds as readonly string[]).includes(kind)) throw new Error("Invalid placements response");
  if (typeof year !== "number" || !Number.isInteger(year)) throw new Error("Invalid placements response");
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) throw new Error("Invalid revision");
  return {
    id: str(value.id), isMine, isBoardEntry, name, kind: kind as PlacementKind, year,
    employer: str(value.employer), role: str(value.role), cityKey: str(value.cityKey), revision, updatedAt: str(value.updatedAt),
  };
}

function parseAlumni(value: unknown): AlumniPin {
  if (!isObject(value)) throw new Error("Invalid placements response");
  if (value.name !== null && typeof value.name !== "string") throw new Error("Invalid placements response");
  return { id: str(value.id), name: value.name, employer: str(value.employer), role: str(value.role), location: str(value.location), gradTerm: str(value.gradTerm) };
}

export function parsePlacementsMap(value: unknown): PlacementsMap {
  if (!isObject(value) || typeof value.canManageAll !== "boolean" || !Array.isArray(value.entries) || !Array.isArray(value.alumni)) throw new Error("Invalid placements response");
  return { canManageAll: value.canManageAll, entries: value.entries.map(parsePlacement), alumni: value.alumni.map(parseAlumni) };
}

// ---- What the map shows ----------------------------------------------------

/** One person at one place, from a placement or an alumni listing. */
export type Pin = {
  id: string;
  name: string;
  employer: string;
  role: string;
  cityKey: string;
  kind: PlacementKind | "ALUMNI";
  year: number | null;
  detail: string;
};

/** "internship-2026", "full-time" (every full-time job), "alumni" or "all". */
export type FilterKey = string;
export type Filter = { key: FilterKey; label: string; count: number };

export function toPins(map: PlacementsMap): { pins: Pin[]; unplaced: AlumniPin[] } {
  const pins: Pin[] = map.entries.map((entry) => ({
    id: entry.id, name: entry.name ?? "Name not set", employer: entry.employer, role: entry.role, cityKey: entry.cityKey,
    kind: entry.kind, year: entry.year, detail: `${entry.kind === "INTERNSHIP" ? "Summer" : "Full-time"} ${entry.year}`,
  }));
  const unplaced: AlumniPin[] = [];
  for (const alum of map.alumni) {
    const city = matchCity(alum.location);
    if (!city) { unplaced.push(alum); continue; }
    pins.push({
      id: `alumni-${alum.id}`, name: alum.name ?? "Name not set", employer: alum.employer, role: alum.role, cityKey: city.key,
      kind: "ALUMNI", year: null, detail: alum.gradTerm ? `Alum · ${alum.gradTerm}` : "Alum",
    });
  }
  return { pins, unplaced };
}

export function pinMatches(pin: Pin, filter: FilterKey): boolean {
  if (filter === "all") return true;
  if (filter === "alumni") return pin.kind === "ALUMNI" || pin.kind === "FULL_TIME";
  const match = /^internship-(\d{4})$/.exec(filter);
  return !!match && pin.kind === "INTERNSHIP" && pin.year === Number(match[1]);
}

/** Summers newest first, then alumni and full-time, then everything. */
export function buildFilters(pins: readonly Pin[]): Filter[] {
  const years = [...new Set(pins.filter((pin) => pin.kind === "INTERNSHIP").map((pin) => pin.year as number))].sort((a, b) => b - a);
  const filters: Filter[] = years.map((year) => ({ key: `internship-${year}`, label: `Summer ${year}`, count: 0 }));
  filters.push({ key: "alumni", label: "Alumni & full-time", count: 0 }, { key: "all", label: "Everyone", count: 0 });
  for (const filter of filters) filter.count = pins.filter((pin) => pinMatches(pin, filter.key)).length;
  return filters.filter((filter) => filter.count > 0 || filter.key === "all");
}

export type CityGroup = { cityKey: string; label: string; pins: Pin[]; employers: string[] };

/** Pins grouped by city, biggest first, with each city's employers by headcount. */
export function groupByCity(pins: readonly Pin[]): CityGroup[] {
  const groups = new Map<string, Pin[]>();
  for (const pin of pins) {
    if (!cityByKey(pin.cityKey)) continue;
    groups.set(pin.cityKey, [...(groups.get(pin.cityKey) ?? []), pin]);
  }
  return [...groups].map(([cityKey, list]) => {
    const counts = new Map<string, number>();
    for (const pin of list) counts.set(pin.employer, (counts.get(pin.employer) ?? 0) + 1);
    const employers = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([employer]) => employer);
    return { cityKey, label: cityByKey(cityKey)!.label, pins: [...list].sort((a, b) => a.name.localeCompare(b.name)), employers };
  }).sort((a, b) => b.pins.length - a.pins.length || a.label.localeCompare(b.label));
}

export function topEmployers(pins: readonly Pin[], limit = 8): { employer: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const pin of pins) counts.set(pin.employer, (counts.get(pin.employer) ?? 0) + 1);
  return [...counts].map(([employer, count]) => ({ employer, count })).sort((a, b) => b.count - a.count || a.employer.localeCompare(b.employer)).slice(0, limit);
}
