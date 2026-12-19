import assert from "node:assert/strict";
import test from "node:test";
import {
  currentWorkspaceHref,
  isChromeFreeWorkspacePath,
  workspaceNavGroups,
  workspaceSwitchDestination,
  type WorkspaceNavFacts,
} from "./workspace-navigation";

const none: WorkspaceNavFacts = {
  canRecruitmentOperations: false, canHashPanel: false, canManageCycle: false, isBoard: false, isOwner: false, votingOpen: false,
  hasSpeedDatingRound: false, hasGroupCaseWork: false, isScreeningReviewer: false, openScreeningCount: 0, hasGradingEvent: false, leadsProject: false,
};
const board: WorkspaceNavFacts = { ...none, canRecruitmentOperations: true, canManageCycle: true, isBoard: true };
const owner: WorkspaceNavFacts = { ...board, canHashPanel: true, isOwner: true };

const tree = (facts: WorkspaceNavFacts) => workspaceNavGroups(facts).map((group) => [group.label, group.links.map(([, label]) => label)] as const);
const hrefs = (facts: WorkspaceNavFacts) => workspaceNavGroups(facts).flatMap((group) => group.links.map(([href]) => href));

test("a member sees a short list in the same six areas", () => {
  assert.deepEqual(tree(none), [
    ["Home", ["My work"]],
    ["People", ["Members", "Alumni", "Where we work"]],
    ["Projects", ["Consulting workbench"]],
    ["Money", ["Club expenses"]],
    ["Club", ["Refer someone", "Benefits", "Club resources"]],
  ]);
});

test("live tasks join Home, and project leads get their link", () => {
  const facts = { ...none, hasGroupCaseWork: true, votingOpen: true, isScreeningReviewer: true, openScreeningCount: 3, hasGradingEvent: true, hasSpeedDatingRound: true, leadsProject: true };
  const groups = new Map(tree(facts));
  assert.deepEqual(groups.get("Home"), ["My work", "Speed Dating", "Group Case", "Hash vote", "Read applications · 3", "Live event"]);
  assert.deepEqual(groups.get("Projects"), ["Projects I lead", "Consulting workbench"]);
});

test("the Board's tree has six areas and every label once", () => {
  assert.deepEqual(tree(board), [
    ["Home", ["Needs you", "My work"]],
    ["People", ["Applicants", "Members", "Alumni", "Where we work"]],
    ["Cycle", ["Application review", "Rounds & events", "Messages", "Referrals", "Coffee chats", "Settings"]],
    ["Projects", ["Projects", "Consulting hub", "Consulting workbench"]],
    ["Money", ["Budget", "Club expenses"]],
    ["Club", ["Governance", "Officer handoffs", "Member standing", "Rush links", "Site insights", "Activity", "Refer someone", "Benefits", "Club resources"]],
  ]);
  const labels = workspaceNavGroups(owner).flatMap((group) => group.links.map(([, label]) => label));
  assert.equal(new Set(labels).size, labels.length, "no label repeats");
  assert.ok(!labels.includes("Decisions") && !labels.includes("Recruitment"), "the ambiguous names are gone");
});

test("applicant outcomes are Hash & release and only the owner sees records and operations", () => {
  const ownerCycle = tree(owner).find(([label]) => label === "Cycle")![1];
  assert.ok(ownerCycle.includes("Hash & release"));
  assert.ok(tree(owner).find(([label]) => label === "Club")![1].join().includes("Cycle records,Operations"));
  assert.ok(!hrefs(board).includes("/admin/records") && !hrefs(board).includes("/admin/operations"));
});

test("gating matches the previous flat lists", () => {
  const committee = { ...none, canRecruitmentOperations: true };
  assert.deepEqual(tree(committee).find(([label]) => label === "Club")![1].slice(0, 2), ["Activity", "Refer someone"], "operators get Activity, not Board tools");
  assert.ok(!hrefs(committee).includes("/admin/budget") && !hrefs(committee).includes("/admin/decisions") && !hrefs(committee).includes("/admin/settings"));
  const panel = { ...none, canHashPanel: true };
  assert.deepEqual(workspaceNavGroups(panel)[0].links[0], ["/admin", "Overview"]);
  assert.ok(hrefs(panel).includes("/admin/hash") && !hrefs(panel).includes("/admin/screening"));
  assert.ok(!hrefs(none).some((href) => href.startsWith("/admin/") && !["/admin/people"].includes(href)), "a member sees only the people directory under /admin");
});

test("the current link follows the URL, including pages that are not links", () => {
  const links = workspaceNavGroups(owner).flatMap((group) => group.links);
  assert.equal(currentWorkspaceHref("/admin", links), "/admin");
  assert.equal(currentWorkspaceHref("/admin/applications/abc", links), "/admin#applicants");
  assert.equal(currentWorkspaceHref("/admin/events/e1", links), "/admin/rounds");
  assert.equal(currentWorkspaceHref("/admin/rounds/r1", links), "/admin/rounds");
  assert.equal(currentWorkspaceHref("/admin/screening/calibrated", links), "/admin/screening");
  assert.equal(currentWorkspaceHref("/admin/provisioning", links), "/admin/people");
  assert.equal(currentWorkspaceHref("/admin/consulting/some/doc", links), "/admin/consulting");
  assert.equal(currentWorkspaceHref("/admin/budget", links), "/admin/budget");
  assert.equal(currentWorkspaceHref("/member/calibration/r1", links), "/member");
  assert.equal(currentWorkspaceHref("/member/budget", links), "/member/budget", "the member's expenses are not Home");
  assert.equal(currentWorkspaceHref("/member", links), "/member");
  assert.equal(currentWorkspaceHref("/admin/unknown", links), null);
});

test("switching cohort keeps a page the target offers and otherwise lands on its home", () => {
  const href = "/admin/budget?cycleId=a&filter=open";
  assert.equal(workspaceSwitchDestination(href, "b", board), "/admin/budget?cycleId=b&filter=open");
  assert.equal(workspaceSwitchDestination("/admin/settings?cycleId=a", "b", { ...board, canManageCycle: false }), "/admin?cycleId=b");
  assert.equal(workspaceSwitchDestination("/admin/screening?cycleId=a", "b", none), "/member?cycleId=b");
  assert.equal(workspaceSwitchDestination("/member/screening?cycleId=a", "b", none), "/member?cycleId=b", "task pages are not assumed for another cohort");
  assert.equal(workspaceSwitchDestination("/admin/rounds/r1?cycleId=a", "b", board), "/admin/rounds?cycleId=b");
  assert.equal(workspaceSwitchDestination("/admin/applications/x?cycleId=a#notes", "b", board), "/admin?cycleId=b#notes");
});

test("standalone pages carry no navigation", () => {
  for (const path of ["/admin/login", "/admin/events/e1/kiosk", "/admin/hash/deliberate", "/member/screening/a1", "/member/calibration/r1"]) assert.ok(isChromeFreeWorkspacePath(path), path);
  for (const path of ["/admin", "/admin/hash", "/member/screening", "/member", "/admin/events/e1", "/admin/applications/a1"]) assert.ok(!isChromeFreeWorkspacePath(path), path);
});
