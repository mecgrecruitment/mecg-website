import { matchesApplicant } from "../../recruitment-roster-search";
import { applicationStatusLabel } from "@/lib/labels";
import { canonicalMajor } from "@/lib/major";
import { DECIDED_PIPELINE_STATUSES, isPipelineStatus } from "@/lib/workflow";

const RETURN_ORIGIN = "https://mecg.local";

export type DossierNavigationRow = {
  id: string;
  submitted_at: string | null;
  status: string;
  hasResume: boolean;
  pnms: { name: string; contact: string; major?: string | null };
};

export function validateRecruitmentReturnTo(value: string | string[] | undefined) {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return "/admin";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/admin";
  try {
    const url = new URL(value, RETURN_ORIGIN);
    if (url.origin !== RETURN_ORIGIN || url.pathname !== "/admin") return "/admin";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/admin";
  }
}

export function applicantDossierHref(applicationId: string, returnTo: string) {
  const query = new URLSearchParams({ returnTo });
  return `/admin/applications/${encodeURIComponent(applicationId)}?${query.toString()}`;
}

export function filterDossierNavigationRows(rows: DossierNavigationRow[], returnTo: string) {
  const url = new URL(validateRecruitmentReturnTo(returnTo), RETURN_ORIGIN);
  const query = (url.searchParams.get("query") ?? url.searchParams.get("search") ?? "").trim().toLowerCase();
  const status = url.searchParams.get("filter");
  const resume = url.searchParams.get("resume") ?? (status === "MISSING_RESUME" ? "MISSING" : null);
  const pipelineView = url.searchParams.get("view") === "PIPELINE";
  const showDecided = url.searchParams.get("decided") === "1";
  const stage = url.searchParams.get("stage");
  const focusedStage = stage && isPipelineStatus(stage) && !DECIDED_PIPELINE_STATUSES.has(stage) ? stage : null;

  return rows.filter((row) => {
    if (pipelineView) {
      const decided = isPipelineStatus(row.status) && DECIDED_PIPELINE_STATUSES.has(row.status);
      if (decided && !showDecided) return false;
      if (focusedStage && !decided && row.status !== focusedStage) return false;
    } else {
      if (status === "DECIDED") {
        if (!isPipelineStatus(row.status) || !DECIDED_PIPELINE_STATUSES.has(row.status)) return false;
      } else if (status && isPipelineStatus(status) && row.status !== status) return false;
      if (resume === "ON_FILE" && !row.hasResume) return false;
      if (resume === "MISSING" && row.hasResume) return false;
    }
    if (query && !matchesApplicant(row.pnms, query)) return false;
    return true;
  });
}

const majorCollator = new Intl.Collator(undefined, { sensitivity: "base" });

// Previous and Next must walk the list in the order the officer saw it, so this
// mirrors the roster's sorts (the stage board is always alphabetical).
export function sortDossierNavigationRows(rows: DossierNavigationRow[], returnTo: string) {
  const url = new URL(validateRecruitmentReturnTo(returnTo), RETURN_ORIGIN);
  const sort = url.searchParams.get("view") === "PIPELINE" ? "NAME" : url.searchParams.get("sort");
  const sorted = [...rows];
  if (sort === "MAJOR") {
    return sorted.sort((a, b) =>
      (a.pnms.major ? 0 : 1) - (b.pnms.major ? 0 : 1)
      || majorCollator.compare(canonicalMajor(a.pnms.major ?? ""), canonicalMajor(b.pnms.major ?? ""))
      || a.pnms.name.localeCompare(b.pnms.name));
  }
  if (sort === "NEWEST") return sorted.sort((a, b) => (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));
  if (sort === "OLDEST") return sorted.sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""));
  return sorted.sort((a, b) => a.pnms.name.localeCompare(b.pnms.name));
}

// Names the list the officer is working through, e.g. "Needs eligibility review".
export function dossierQueueLabel(returnTo: string) {
  const url = new URL(validateRecruitmentReturnTo(returnTo), RETURN_ORIGIN);
  const params = url.searchParams;
  const searched = Boolean((params.get("query") ?? params.get("search") ?? "").trim());
  let label: string;
  if (params.get("view") === "PIPELINE") {
    const stage = params.get("stage");
    label = stage && isPipelineStatus(stage) ? applicationStatusLabel(stage) : "All stages";
  } else {
    const filter = params.get("filter");
    const resume = params.get("resume") ?? (filter === "MISSING_RESUME" ? "MISSING" : null);
    const status = filter && isPipelineStatus(filter) ? filter : null;
    if (filter === "DECIDED") label = "Decided or withdrawn";
    else if (status === "SUBMITTED" && !resume) label = "Needs eligibility review";
    else if (status) label = applicationStatusLabel(status);
    else if (resume === "MISSING") label = "Missing resume";
    else if (resume === "ON_FILE") label = "Resume on file";
    else label = "All applicants";
    if (status && resume === "MISSING") label += " · missing resume";
  }
  return searched ? `${label} · search results` : label;
}
