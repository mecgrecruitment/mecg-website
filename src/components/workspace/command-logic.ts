// Pure logic for the command menu: which destinations a role may see, how a
// query ranks them, and how applicants are searched without leaking blind data.

import { matchesApplicant } from "@/app/admin/recruitment-roster-search";
import { workspaceAdminTools, workspaceMemberTools, type WorkspaceNavLink } from "@/lib/workspace-navigation";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";

export type CommandDestination = { href: string; label: string; group: string };
export type CommandApplicant = {
  id: string;
  /** Already blind-resolved by the server: an applicant code for panel-only viewers. */
  label: string;
  /** Searchable contact. Must be omitted for blind viewers; it is ignored when `blind` is set. */
  contact?: string;
  hint?: string;
};
export type CommandItem =
  | { kind: "destination"; id: string; label: string; hint: string; href: string }
  | { kind: "applicant"; id: string; label: string; hint: string; href: string };

export type CommandAccess = {
  canRecruitmentOperations: boolean;
  canManageCycle: boolean;
  canHashPanel: boolean;
  isBoard: boolean;
  isOwner: boolean;
  member: {
    hasSpeedDatingRound: boolean;
    hasGroupCaseWork: boolean;
    votingOpen: boolean;
    isScreeningReviewer: boolean;
    openScreeningCount: number;
    hasGradingEvent: boolean;
    leadsProject: boolean;
  };
};

/**
 * Same gating as WorkspaceNav, expressed once and without any I/O. The primary
 * group mirrors WorkspaceNav's own list; when the shell rewrite moves that list
 * into workspace-navigation.ts, replace the first block with the shared export.
 */
export function commandDestinations(access: CommandAccess, cycleId: string | null): CommandDestination[] {
  const primary: WorkspaceNavLink[] = [
    ["/member", "My work"],
    ...(access.canRecruitmentOperations
      ? ([["/admin", "Recruitment"], ["/admin/screening", "Application review"], ["/admin/rounds", "Interviews"]] as const)
      : []),
    ...(!access.canRecruitmentOperations && access.canHashPanel ? ([["/admin", "Overview"]] as const) : []),
    ...(access.canHashPanel ? ([["/admin/hash", "Decisions"]] as const) : []),
    ...(access.canRecruitmentOperations ? ([["/admin/messages", "Communications"]] as const) : []),
  ];
  const member = workspaceMemberTools(access.member);
  const admin = workspaceAdminTools({
    canRecruitmentOperations: access.canRecruitmentOperations,
    canManageCycle: access.canManageCycle,
    isBoard: access.isBoard,
    isOwner: access.isOwner,
  });
  const groups: [string, readonly WorkspaceNavLink[]][] = [["Go to", primary], ["My tools", member], ["Administration", admin]];
  const seen = new Set<string>();
  const result: CommandDestination[] = [];
  for (const [group, links] of groups) {
    for (const [href, label] of links) {
      const key = href.split(/[?#]/, 1)[0];
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ href: withWorkspaceCycle(href, cycleId), label, group });
    }
  }
  return result;
}

function rank(label: string, term: string): number {
  const text = label.toLowerCase();
  if (text === term) return 0;
  if (text.startsWith(term)) return 1;
  if (text.split(/[\s·/-]+/).some((word) => word.startsWith(term))) return 2;
  if (text.includes(term)) return 3;
  return -1;
}

export const MAX_APPLICANT_RESULTS = 8;

/**
 * Empty query lists the destinations only. A query ranks destinations by label and
 * applicants through the roster's own matcher. Blind viewers match the label (the
 * applicant code) and never the contact.
 */
export function filterCommands({
  query,
  destinations,
  applicants,
  blind,
  applicantHref,
  applicantLimit = MAX_APPLICANT_RESULTS,
}: {
  query: string;
  destinations: readonly CommandDestination[];
  applicants: readonly CommandApplicant[];
  blind: boolean;
  /** Dossier URL with an `{id}` placeholder; the id is URL-encoded on substitution. */
  applicantHref: string;
  applicantLimit?: number;
}): CommandItem[] {
  const term = query.trim().toLowerCase();
  const destinationItems = (list: readonly CommandDestination[]): CommandItem[] =>
    list.map((destination) => ({ kind: "destination", id: `go:${destination.href}`, label: destination.label, hint: destination.group, href: destination.href }));
  if (!term) return destinationItems(destinations);

  const ranked = destinations
    .map((destination, index) => ({ destination, index, score: rank(destination.label, term) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.destination);

  const people = applicants
    .filter((applicant) => matchesApplicant({ name: applicant.label, contact: blind ? "" : applicant.contact ?? "" }, term))
    .sort((a, b) => {
      const scoreA = rank(a.label, term);
      const scoreB = rank(b.label, term);
      return (scoreA < 0 ? 9 : scoreA) - (scoreB < 0 ? 9 : scoreB) || a.label.localeCompare(b.label);
    })
    .slice(0, applicantLimit)
    .map((applicant): CommandItem => ({ kind: "applicant", id: `applicant:${applicant.id}`, label: applicant.label, hint: applicant.hint ?? "Applicant", href: applicantHref.replace("{id}", encodeURIComponent(applicant.id)) }));

  return [...destinationItems(ranked), ...people];
}

/** Wrap-around move through the result list for the combobox's active option. */
export function moveActive(index: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (index < 0) return delta === 1 ? 0 : count - 1;
  return (index + delta + count) % count;
}

/** Shortcut that opens the menu: Cmd/Ctrl+K anywhere, "/" only when not typing. */
export function opensCommandMenu(event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, typing: boolean): boolean {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") return true;
  return event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
}
