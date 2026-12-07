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
    ["/member/tools/pipeline", "Pipeline"],
    ["/member/tools/evidence", "Evidence library"],
    ["/member/tools/lab", "AI lab"],
    ["/member/staffing", "Staffing availability"],
    ["/member/budget", "Budget requests"],
    ["/member/alumni", "Alumni"],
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
    ...(canManageCycle ? [["/admin/staffing", "Staffing"] as const] : []),
    ...(isBoard ? [["/admin/opportunities", "Opportunities"] as const] : []),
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
