import { PIPELINE_STATUSES, type PipelineStatus } from "@/lib/workflow";
import { canonicalMajor } from "@/lib/major";
import { compareWithBlanksLast, type TableSort } from "@/components/workspace/table-logic";

export const ROSTER_SORT_KEYS = ["name", "major", "stage", "submitted", "evals"] as const;
export type RosterSortKey = (typeof ROSTER_SORT_KEYS)[number];
export type RosterSort = { key: RosterSortKey; dir: "asc" | "desc" };

export const DEFAULT_ROSTER_SORT: RosterSort = { key: "name", dir: "asc" };

// `sort` URL values that predate the table. Old bookmarks and returnTo links keep working.
const LEGACY: Record<string, RosterSort> = {
  NAME: { key: "name", dir: "asc" },
  MAJOR: { key: "major", dir: "asc" },
  NEWEST: { key: "submitted", dir: "desc" },
  OLDEST: { key: "submitted", dir: "asc" },
};

function isKey(value: string): value is RosterSortKey {
  return (ROSTER_SORT_KEYS as readonly string[]).includes(value);
}

export function parseRosterSort(value: string | null | undefined): RosterSort {
  if (!value) return DEFAULT_ROSTER_SORT;
  const legacy = LEGACY[value];
  if (legacy) return legacy;
  const dir = value.startsWith("-") ? "desc" : "asc";
  const key = value.replace(/^-/, "");
  return isKey(key) ? { key, dir } : DEFAULT_ROSTER_SORT;
}

/** Null for the default, legacy words where they exist, `key` or `-key` otherwise. */
export function formatRosterSort(sort: TableSort): string | null {
  if (sort.key === "name" && sort.dir === "asc") return null;
  if (sort.key === "major" && sort.dir === "asc") return "MAJOR";
  if (sort.key === "submitted") return sort.dir === "desc" ? "NEWEST" : "OLDEST";
  return sort.dir === "desc" ? `-${sort.key}` : sort.key;
}

export function toRosterSort(sort: TableSort): RosterSort {
  return isKey(sort.key) ? { key: sort.key, dir: sort.dir } : DEFAULT_ROSTER_SORT;
}

type SortableApplicant = {
  id: string;
  name: string;
  major: string;
  status: PipelineStatus;
  submittedAt: string;
  evaluations?: { submitted: number } | null;
};

const stageIndex = new Map<string, number>(PIPELINE_STATUSES.map((status, index) => [status, index]));
const nameCompare = (a: SortableApplicant, b: SortableApplicant) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function sortRoster<T extends SortableApplicant>(rows: readonly T[], sort: RosterSort): T[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  const majors = new Map(rows.map((row) => [row.id, canonicalMajor(row.major)]));
  return [...rows].sort((a, b) => {
    switch (sort.key) {
      case "major":
        return compareWithBlanksLast(majors.get(a.id), majors.get(b.id), sort.dir) || nameCompare(a, b);
      case "stage":
        return sign * ((stageIndex.get(a.status) ?? 99) - (stageIndex.get(b.status) ?? 99)) || nameCompare(a, b);
      case "submitted":
        return sign * a.submittedAt.localeCompare(b.submittedAt) || nameCompare(a, b);
      case "evals":
        return compareWithBlanksLast(a.evaluations?.submitted, b.evaluations?.submitted, sort.dir) || nameCompare(a, b);
      default:
        return sign * a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    }
  });
}
