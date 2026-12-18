import { switchedWorkspaceHref, withWorkspaceCycle } from "./workspace-cycle-url.ts";

export type WorkspaceNavLink = readonly [href: string, label: string];
export type WorkspaceNavGroup = { label: string; links: WorkspaceNavLink[] };

// Everything the navigation needs to decide what a person sees in one cohort.
// Capability flags come from memberships (cheap, known for every cohort); the
// task flags come from the cohort's workspace context and are only known for
// the cohort the server rendered.
export type WorkspaceNavFacts = {
  canRecruitmentOperations: boolean;
  canHashPanel: boolean;
  canManageCycle: boolean;
  isBoard: boolean;
  isOwner: boolean;
  votingOpen: boolean;
  hasSpeedDatingRound: boolean;
  hasGroupCaseWork: boolean;
  isScreeningReviewer: boolean;
  openScreeningCount: number;
  hasGradingEvent: boolean;
  leadsProject: boolean;
};

// The task-driven slice of the facts: known only for one cohort at a time, so
// the client fetches it per cohort instead of guessing (see workspace-nav-context).
export type WorkspaceNavContext = Pick<WorkspaceNavFacts, "hasSpeedDatingRound" | "hasGroupCaseWork" | "isScreeningReviewer" | "openScreeningCount" | "hasGradingEvent">;
export type WorkspaceNavContextPayload = { cycleId: string; context: WorkspaceNavContext; leadsProject: boolean };

export const NO_NAV_CONTEXT: WorkspaceNavContext = { hasSpeedDatingRound: false, hasGroupCaseWork: false, isScreeningReviewer: false, openScreeningCount: 0, hasGradingEvent: false };

// Defensive parse of the nav-context endpoint's JSON; anything malformed is rejected.
export function parseNavContextPayload(value: unknown, cycleId: string): WorkspaceNavContextPayload | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const context = record.context as Record<string, unknown> | undefined;
  if (record.cycleId !== cycleId || !context || typeof context !== "object" || typeof record.leadsProject !== "boolean") return null;
  const flag = (key: string) => context[key] === true;
  const count = context.openScreeningCount;
  return {
    cycleId,
    leadsProject: record.leadsProject,
    context: {
      hasSpeedDatingRound: flag("hasSpeedDatingRound"),
      hasGroupCaseWork: flag("hasGroupCaseWork"),
      isScreeningReviewer: flag("isScreeningReviewer"),
      openScreeningCount: typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
      hasGradingEvent: flag("hasGradingEvent"),
    },
  };
}

export const APPLICANT_ROSTER_HREF = "/admin#applicants";

// Six areas. A link appears in exactly one of them, and no label is used twice:
// applicant outcomes are "Hash & release" and the governance log is "Governance".
// Gating is unchanged from the previous flat lists.
export function workspaceNavGroups(facts: WorkspaceNavFacts): WorkspaceNavGroup[] {
  const operates = facts.canRecruitmentOperations;
  const officer = operates || facts.canHashPanel;
  const groups: WorkspaceNavGroup[] = [
    {
      label: "Home",
      links: [
        ...(officer ? [["/admin", operates ? "Needs you" : "Overview"] as const] : []),
        ["/member", "My work"],
        ...(facts.hasSpeedDatingRound ? [["/member/speed-dating", "Speed Dating"] as const] : []),
        ...(facts.hasGroupCaseWork ? [["/member/group-case", "Group Case"] as const] : []),
        ...(facts.votingOpen ? [["/member/hash", "Hash vote"] as const] : []),
        ...(facts.isScreeningReviewer
          ? [["/member/screening", `Read applications${facts.openScreeningCount ? ` · ${facts.openScreeningCount}` : ""}`] as const]
          : []),
        ...(facts.hasGradingEvent ? [["/member/event", "Live event"] as const] : []),
      ],
    },
    {
      label: "People",
      links: [
        ...(officer ? [[APPLICANT_ROSTER_HREF, "Applicants"] as const] : []),
        ["/admin/people", "Members"],
        ["/member/alumni", "Alumni"],
        ["/member/placements", "Where we work"],
      ],
    },
    {
      label: "Cycle",
      links: [
        ...(operates ? [["/admin/screening", "Application review"] as const, ["/admin/rounds", "Rounds & events"] as const] : []),
        ...(facts.canHashPanel ? [["/admin/hash", "Hash & release"] as const] : []),
        ...(operates ? [["/admin/messages", "Messages"] as const, ["/admin/referrals", "Referrals"] as const] : []),
        ...(facts.isBoard ? [["/admin/coffee-chats", "Coffee chats"] as const] : []),
        ...(facts.canManageCycle ? [["/admin/settings", "Settings"] as const] : []),
      ],
    },
    {
      label: "Projects",
      links: [
        ...(facts.isBoard ? [["/admin/projects", "Projects"] as const, ["/admin/consulting", "Consulting hub"] as const] : []),
        ...(facts.leadsProject ? [["/member/projects", "Projects I lead"] as const] : []),
        ["/member/consulting", "Consulting workbench"],
      ],
    },
    {
      label: "Money",
      links: [
        ...(facts.isBoard ? [["/admin/budget", "Budget"] as const] : []),
        ["/member/budget", "Club expenses"],
      ],
    },
    {
      label: "Club",
      links: [
        ...(facts.isBoard ? [
          ["/admin/decisions", "Governance"] as const,
          ["/admin/handoffs", "Officer handoffs"] as const,
          ["/admin/standing", "Member standing"] as const,
          ["/admin/links", "Rush links"] as const,
          ["/admin/insights", "Site insights"] as const,
        ] : []),
        ...(operates ? [["/admin/audit", "Activity"] as const] : []),
        ...(facts.isOwner ? [["/admin/records", "Cycle records"] as const, ["/admin/operations", "Operations"] as const] : []),
        ["/member/refer", "Refer someone"],
        ["/member/benefits", "Benefits"],
        ["/member/resources", "Club resources"],
      ],
    },
  ];
  return groups.filter((group) => group.links.length);
}

const basePath = (href: string) => href.split(/[?#]/, 1)[0];

// Pages that are not links of their own belong to the link that leads to them.
const PATH_ALIASES: ReadonlyArray<readonly [prefix: string, target: string]> = [
  ["/admin/applications", APPLICANT_ROSTER_HREF],
  ["/admin/events", "/admin/rounds"],
  ["/admin/provisioning", "/admin/people"],
  ["/member/calibration", "/member"],
];

// The link whose page the pathname is on or under. This replaces the `current`
// prop every page used to pass, so it can never disagree with the URL.
export function currentWorkspaceHref(pathname: string, links: readonly WorkspaceNavLink[]): string | null {
  const path = basePath(pathname).replace(/\/+$/, "") || "/";
  const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const aliased = PATH_ALIASES.find(([prefix]) => under(prefix));
  const hrefs = links.map(([href]) => href);
  if (aliased) {
    const target = hrefs.find((href) => href === aliased[1]) ?? hrefs.find((href) => basePath(href) === basePath(aliased[1]));
    if (target) return target;
  }
  let best: string | null = null;
  for (const href of hrefs) {
    if (href.includes("#")) continue;
    const candidate = basePath(href);
    // /admin and /member are roots; everything would sit under them.
    const matches = candidate === "/admin" || candidate === "/member" ? path === candidate : under(candidate);
    if (matches && (!best || basePath(best).length < candidate.length)) best = href;
  }
  return best;
}

// Where a cohort's people land when the page they were on is not theirs there.
export function workspaceHomeHref(facts: Pick<WorkspaceNavFacts, "canRecruitmentOperations" | "canHashPanel">) {
  return facts.canRecruitmentOperations || facts.canHashPanel ? "/admin" : "/member";
}

// Switching cohort keeps the page when the target cohort offers it, otherwise it
// lands on that cohort's home instead of an error. Task links are unknown for
// the target, so they fall back to home as well.
export function workspaceSwitchDestination(href: string, cycleId: string, target: WorkspaceNavFacts): string {
  const switched = switchedWorkspaceHref(href, cycleId);
  const pathname = new URL(switched, "https://workspace.invalid").pathname;
  const links = workspaceNavGroups({
    ...target,
    hasSpeedDatingRound: false,
    hasGroupCaseWork: false,
    isScreeningReviewer: false,
    openScreeningCount: 0,
    hasGradingEvent: false,
  }).flatMap((group) => group.links);
  return currentWorkspaceHref(pathname, links) ? switched : withWorkspaceCycle(workspaceHomeHref(target), cycleId);
}

// Pages that deliberately carry no navigation: the projector, the facilitated
// room, the blind-review read view and calibration. They stay chrome-free.
export function isChromeFreeWorkspacePath(pathname: string) {
  const path = basePath(pathname);
  return path === "/admin/login"
    || /^\/admin\/events\/[^/]+\/kiosk(?:\/|$)/.test(path)
    || path === "/admin/hash/deliberate" || path.startsWith("/admin/hash/deliberate/")
    || /^\/member\/screening\/[^/]+/.test(path)
    || /^\/member\/calibration\/[^/]+/.test(path);
}
