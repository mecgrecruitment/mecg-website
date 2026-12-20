import assert from "node:assert/strict";
import test from "node:test";
import { findWorkspacePages, workspaceGroups, secondaryDestinationLabel, workspaceAdminTools, workspaceMemberTools } from "./workspace-navigation";

test("live member tools expose screening, voting, and event tasks with the open count", () => {
  assert.deepEqual(workspaceMemberTools({
    hasSpeedDatingRound: false,
    hasGroupCaseWork: true,
    votingOpen: true,
    isScreeningReviewer: true,
    openScreeningCount: 3,
    hasGradingEvent: true,
  }), [
    ["/member/group-case", "Group Case"],
    ["/member/hash", "Hash vote"],
    ["/member/screening", "Read applications · 3"],
    ["/member/event", "Live event"],
    ["/member/refer", "Refer someone"],
    ["/member/benefits", "Benefits"],
    ["/member/budget", "Club expenses"],
    ["/member/alumni", "Alumni"],
    ["/member/placements", "Where we work"],
    ["/member/resources", "Club resources"],
    ["/admin/people", "People"],
  ]);
});

test("Speed Dating appears for an eligible member without screening access", () => {
  assert.deepEqual(workspaceMemberTools({
    hasSpeedDatingRound: true,
    hasGroupCaseWork: false,
    votingOpen: false,
    isScreeningReviewer: false,
    openScreeningCount: 0,
    hasGradingEvent: false,
  }), [
    ["/member/speed-dating", "Speed Dating"],
    ["/member/refer", "Refer someone"],
    ["/member/benefits", "Benefits"],
    ["/member/budget", "Club expenses"],
    ["/member/alumni", "Alumni"],
    ["/member/placements", "Where we work"],
    ["/member/resources", "Club resources"],
    ["/admin/people", "People"],
  ]);
});

test("recruitment operators can discover activity without receiving Board tools", () => {
  assert.deepEqual(workspaceAdminTools({
    canRecruitmentOperations: true,
    canManageCycle: false,
    isBoard: false,
    isOwner: false,
  }), [
    ["/admin/audit", "Activity"],
  ]);
});

test("owners receive every administrative destination", () => {
  assert.deepEqual(workspaceAdminTools({
    canRecruitmentOperations: true,
    canManageCycle: true,
    isBoard: true,
    isOwner: true,
  }), [
    ["/admin/audit", "Activity"],
    ["/admin/projects", "Projects"],
    ["/admin/links", "Rush links"],
    ["/admin/insights", "Site insights"],
    ["/admin/coffee-chats", "Coffee chats"],
    ["/admin/standing", "Member standing"],
    ["/admin/decisions", "Board decisions"],
    ["/admin/handoffs", "Officer handoffs"],
    ["/admin/budget", "Budget"],
    ["/admin/consulting", "Consulting hub"],
    ["/admin/settings", "Settings"],
    ["/admin/records", "Cycle records"],
    ["/admin/operations", "Operations"],
  ]);
});

test("the secondary navigation trigger names the current destination", () => {
  assert.equal(
    secondaryDestinationLabel("/admin/projects?cycle=fall", [["/admin/projects", "Projects"]]),
    "Projects",
  );
  assert.equal(secondaryDestinationLabel("/admin", [["/admin/projects", "Projects"]]), undefined);
});

test("only current project leads see the projects-I-lead link, after live tasks", () => {
  const base = { hasSpeedDatingRound: false, hasGroupCaseWork: false, votingOpen: false, isScreeningReviewer: false, openScreeningCount: 0, hasGradingEvent: true };
  assert.equal(workspaceMemberTools(base).some(([href]) => href === "/member/projects"), false);
  const links = workspaceMemberTools({ ...base, leadsProject: true });
  assert.deepEqual(links.slice(0, 2), [["/member/event", "Live event"], ["/member/projects", "Projects I lead"]]);
});

test("search aliases work only for pages already visible to this role", () => {
  const member = workspaceGroups([], [["/member/screening", "Read applications · 3"], ["/member/refer", "Refer someone"]], []);
  assert.deepEqual(member.map(({ label }) => label), ["My assignments", "Club"]);
  assert.deepEqual(findWorkspacePages(member, "DELiVERY"), []);
  assert.deepEqual(findWorkspacePages(member, "Operations"), []);
  assert.equal(findWorkspacePages(member, "révïewer  rubric")[0].href, "/member/screening");
  const admin = workspaceGroups([["/admin/messages", "Email"]], [], [
    ["/admin/settings", "Cycle settings"], ["/admin/links", "Join links"], ["/admin/standing", "Standing"],
  ]);
  assert.deepEqual(admin.map(({ label }) => label), ["Recruitment", "Board", "Administration"]);
  assert.equal(findWorkspacePages(admin, "  delivery queue")[0].href, "/admin/messages");
  assert.equal(findWorkspacePages(admin, "deadline")[0].href, "/admin/settings");
  assert.equal(findWorkspacePages(admin, "").length, 4);
});
