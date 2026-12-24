export type WorkspaceNavLink = readonly [href: string, label: string];

export function workspaceMemberTools({
  hasSpeedDatingRound,
  hasGroupCaseWork,
  votingOpen,
  isScreeningReviewer,
  openScreeningCount,
  hasGradingEvent,
  leadsProject = false,
}: {
  hasSpeedDatingRound: boolean;
  hasGroupCaseWork: boolean;
  votingOpen: boolean;
  isScreeningReviewer: boolean;
  openScreeningCount: number;
  hasGradingEvent: boolean;
  leadsProject?: boolean;
}): WorkspaceNavLink[] {
  return [
    ...(hasSpeedDatingRound ? [["/member/speed-dating", "Speed Dating"] as const] : []),
    ...(hasGroupCaseWork ? [["/member/group-case", "Group Case"] as const] : []),
    ...(votingOpen ? [["/member/hash", "Hash vote"] as const] : []),
    ...(isScreeningReviewer
      ? [["/member/screening", `Read applications${openScreeningCount ? ` · ${openScreeningCount}` : ""}`] as const]
      : []),
    ...(hasGradingEvent ? [["/member/event", "Live event"] as const] : []),
    ...(leadsProject ? [["/member/projects", "Projects I lead"] as const] : []),
    ["/member/refer", "Refer someone"],
    ["/member/benefits", "Benefits"],
    ["/member/budget", "Club expenses"],
    ["/member/alumni", "Alumni"],
    ["/member/placements", "Where we work"],
    ["/member/resources", "Club resources"],
    ["/admin/people", "People"],
  ];
}

export function workspaceAdminTools({
  canRecruitmentOperations,
  canManageCycle,
  isBoard,
  isOwner,
}: {
  canRecruitmentOperations: boolean;
  canManageCycle: boolean;
  isBoard: boolean;
  isOwner: boolean;
}): WorkspaceNavLink[] {
  return [
    ...(canRecruitmentOperations
      ? [["/admin/audit", "Activity"] as const]
      : []),
    ...(isBoard ? [["/admin/projects", "Projects"] as const, ["/admin/links", "Rush links"] as const, ["/admin/insights", "Site insights"] as const, ["/admin/coffee-chats", "Coffee chats"] as const] : []),
    ...(isBoard ? [["/admin/standing", "Member standing"] as const] : []),
    ...(isBoard ? [["/admin/decisions", "Board decisions"] as const] : []),
    ...(isBoard ? [["/admin/handoffs", "Officer handoffs"] as const] : []),
    ...(isBoard ? [["/admin/budget", "Budget"] as const] : []),
    ...(isBoard ? [["/admin/consulting", "Consulting hub"] as const] : []),
    ...(canManageCycle ? [["/admin/settings", "Settings"] as const] : []),
    ...(isOwner ? [["/admin/records", "Cycle records"] as const] : []),
    ...(isOwner ? [["/admin/operations", "Operations"] as const] : []),
  ];
}

export function secondaryDestinationLabel(
  current: string,
  links: readonly WorkspaceNavLink[],
) {
  const currentPath = current.split(/[?#]/, 1)[0];
  return links.find(([href]) => href.split(/[?#]/, 1)[0] === currentPath)?.[1];
}

export type WorkspaceGroup = { label: string; links: readonly WorkspaceNavLink[] };

// Only group links the server has already authorized. The page finder consumes
// the same list, so searching cannot discover another role's destinations.
export function workspaceGroups(
  recruitment: WorkspaceNavLink[],
  personal: WorkspaceNavLink[],
  administration: WorkspaceNavLink[],
): WorkspaceGroup[] {
  const work = new Set(["/member/outreach", "/member/speed-dating", "/member/group-case", "/member/hash", "/member/screening", "/member/event", "/member/projects"]);
  const outreach = new Set(["/admin/links", "/admin/coffee-chats"]);
  const board = new Set(["/admin/projects", "/admin/standing", "/admin/budget", "/admin/decisions", "/admin/handoffs", "/admin/consulting", "/admin/insights"]);
  const groups: WorkspaceGroup[] = [
    { label: "Recruitment", links: [...recruitment, ...administration.filter(([href]) => outreach.has(href))] },
    { label: "My assignments", links: personal.filter(([href]) => work.has(href)) },
    { label: "Club", links: personal.filter(([href]) => !work.has(href)) },
    { label: "Board", links: administration.filter(([href]) => board.has(href)) },
    { label: "Administration", links: administration.filter(([href]) => !board.has(href) && !outreach.has(href)) },
  ];
  return groups.filter(({ links }) => links.length);
}

const SEARCH_TERMS: Record<string, string> = {
  "/member/outreach": "email replies companies pipeline campaigns",
  "/admin": "applicants roster applications pipeline eligibility",
  "/admin/screening": "screening rankings assignments rubric",
  "/admin/rounds": "rounds events attendance check in calendar schedule scoring",
  "/admin/hash": "hash vote ballot deliberation evidence release offers",
  "/admin/messages": "email mail messages send history communications delivery queue failures",
  "/admin/people": "directory members accounts",
  "/admin/projects": "client engagement",
  "/admin/records": "archive export retention",
  "/admin/settings": "cycle cohort questions deadline portal dates",
  "/admin/operations": "readiness health configuration database",
  "/admin/provisioning": "accounts recovery",
  "/admin/audit": "audit log changes",
  "/member": "home tasks assignments",
  "/member/placements": "placements internship jobs",
  "/member/budget": "reimbursement budget",
  "/member/screening": "screening reviewer rubric",
};

function searchable(label: string) {
  return label.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function findWorkspacePages(groups: readonly WorkspaceGroup[], query: string) {
  const terms = searchable(query).split(" ");
  return groups.flatMap(({ label: group, links }) => links.flatMap(([href, label]) => {
    const path = href.split(/[?#]/, 1)[0];
    const index = searchable([label, group, SEARCH_TERMS[path]].join(" "));
    return terms.every((term) => index.includes(term)) ? [{ href, label, group }] : [];
  }));
}
