import assert from "node:assert/strict";
import test from "node:test";
import {
  commandActions,
  commandDestinations,
  filterCommands,
  moveActive,
  opensCommandMenu,
  type CommandAccess,
  type CommandApplicant,
} from "./command-logic.ts";

const NONE: CommandAccess = {
  canRecruitmentOperations: false,
  canManageCycle: false,
  canHashPanel: false,
  isBoard: false,
  isOwner: false,
  member: { hasSpeedDatingRound: false, hasGroupCaseWork: false, votingOpen: false, isScreeningReviewer: false, openScreeningCount: 0, hasGradingEvent: false, leadsProject: false },
};
const labels = (access: CommandAccess) => commandDestinations(access, "cycle-1").map((destination) => destination.label);

test("a plain member sees member tools and nothing administrative", () => {
  const seen = labels(NONE);
  assert.ok(seen.includes("My work"));
  assert.ok(seen.includes("Club expenses"));
  for (const hidden of ["Applicants", "Hash & release", "Budget", "Settings", "Cycle records", "Operations", "Governance"]) {
    assert.ok(!seen.includes(hidden), hidden);
  }
});

test("committee members get recruitment tools but not Board or Owner tools", () => {
  const seen = labels({ ...NONE, canRecruitmentOperations: true });
  assert.ok(seen.includes("Applicants") && seen.includes("Messages") && seen.includes("Activity"));
  assert.ok(!seen.includes("Budget") && !seen.includes("Hash & release") && !seen.includes("Settings"));
});

test("Board gets budget and Settings, only Owner gets records and operations", () => {
  const board = labels({ ...NONE, canRecruitmentOperations: true, canManageCycle: true, isBoard: true });
  assert.ok(board.includes("Budget") && board.includes("Settings") && board.includes("Governance"));
  assert.ok(!board.includes("Cycle records") && !board.includes("Operations"));
  const owner = labels({ ...NONE, canRecruitmentOperations: true, canManageCycle: true, canHashPanel: true, isBoard: true, isOwner: true });
  assert.ok(owner.includes("Cycle records") && owner.includes("Operations") && owner.includes("Hash & release"));
});

test("a panel-only member sees Overview and Hash & release, not operator tools", () => {
  const seen = labels({ ...NONE, canHashPanel: true });
  assert.ok(seen.includes("Overview") && seen.includes("Hash & release"));
  // The panel keeps its blind roster (Applicants), but none of the operator tools.
  assert.ok(!seen.includes("Needs you") && !seen.includes("Messages"));
});

test("contextual member tools follow the cycle's live state", () => {
  assert.ok(!labels(NONE).includes("Speed Dating"));
  const live = labels({ ...NONE, member: { ...NONE.member, hasSpeedDatingRound: true, isScreeningReviewer: true, openScreeningCount: 3, leadsProject: true } });
  assert.ok(live.includes("Speed Dating") && live.includes("Read applications · 3") && live.includes("Projects I lead"));
});

test("destinations are de-duplicated by path and carry the selected cycle", () => {
  const all = commandDestinations({ ...NONE, canRecruitmentOperations: true, canManageCycle: true, isBoard: true }, "cycle-1");
  const paths = all.map((destination) => destination.href.replace(/\?[^#]*/, ""));
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(all.every((destination) => destination.href.includes("cycleId=cycle-1")));
});

const DESTINATIONS = commandDestinations({ ...NONE, canRecruitmentOperations: true }, "c");
const APPLICANTS: CommandApplicant[] = [
  { id: "a1", label: "Priya Raman", contact: "praman@umich.edu", hint: "Interview" },
  { id: "a2", label: "Priyanka Das", contact: "pdas@umich.edu" },
  { id: "a3", label: "Sam Ortiz", contact: "priya.friend@umich.edu" },
  { id: "a4", label: "Applicant 7F3A21", contact: "" },
];
const TEMPLATE = "/admin/applications/{id}?returnTo=%2Fadmin";
const run = (query: string, blind = false, applicants = APPLICANTS) =>
  filterCommands({ query, destinations: DESTINATIONS, applicants, blind, applicantHref: TEMPLATE });

test("an empty query lists destinations only, so applicant names never appear unprompted", () => {
  const items = run("");
  assert.ok(items.length > 0);
  assert.ok(items.every((item) => item.kind === "destination"));
});

test("a query ranks a prefix above a substring and finds destinations by label", () => {
  const items = run("rou");
  assert.equal(items[0].label, "Rounds & events");
  assert.ok(items.every((item) => item.kind === "destination"));
});

test("applicants match by name or contact through the roster matcher, best match first", () => {
  const people = run("priya").filter((item) => item.kind === "applicant").map((item) => item.label);
  assert.deepEqual(people, ["Priya Raman", "Priyanka Das", "Sam Ortiz"]);
});

test("applicant results link to the dossier with the id encoded", () => {
  const item = run("sam").find((candidate) => candidate.kind === "applicant");
  assert.equal(item?.href, "/admin/applications/a3?returnTo=%2Fadmin");
  const odd = filterCommands({ query: "x", destinations: [], applicants: [{ id: "a/b?c", label: "X Person" }], blind: false, applicantHref: TEMPLATE });
  assert.equal(odd[0].href, "/admin/applications/a%2Fb%3Fc?returnTo=%2Fadmin");
});

test("blind viewers match applicant codes but never contact details", () => {
  assert.deepEqual(run("praman", true).filter((item) => item.kind === "applicant"), []);
  assert.deepEqual(run("praman", false).filter((item) => item.kind === "applicant").map((item) => item.label), ["Priya Raman"]);
  assert.deepEqual(run("7f3a", true).filter((item) => item.kind === "applicant").map((item) => item.label), ["Applicant 7F3A21"]);
});

test("applicant results are capped and an unmatched query returns nothing", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ id: `${index}`, label: `Alex ${index}` }));
  assert.equal(run("alex", false, many).length, 8);
  assert.deepEqual(run("zzzz"), []);
});

test("a role without a destination cannot find it by name", () => {
  const items = filterCommands({ query: "budget", destinations: commandDestinations(NONE, "c"), applicants: [], blind: false, applicantHref: TEMPLATE });
  assert.ok(items.every((item) => !/^Budget$/.test(item.label)));
});

test("the active option wraps in both directions and handles an empty list", () => {
  assert.equal(moveActive(0, -1, 3), 2);
  assert.equal(moveActive(2, 1, 3), 0);
  assert.equal(moveActive(-1, 1, 3), 0);
  assert.equal(moveActive(-1, -1, 3), 2);
  assert.equal(moveActive(0, 1, 0), -1);
});

test("Cmd or Ctrl+K always opens; slash opens only when not typing and without modifiers", () => {
  const key = (init: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }>) =>
    ({ key: "k", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...init });
  assert.equal(opensCommandMenu(key({ metaKey: true }), true), true);
  assert.equal(opensCommandMenu(key({ ctrlKey: true, key: "K" }), false), true);
  assert.equal(opensCommandMenu(key({}), false), false);
  assert.equal(opensCommandMenu(key({ key: "/" }), false), true);
  assert.equal(opensCommandMenu(key({ key: "/" }), true), false);
  assert.equal(opensCommandMenu(key({ key: "/", ctrlKey: true }), false), false);
});

test("actions only navigate, carry the cohort, and are gated like the sidebar", () => {
  const member = commandActions({ canRecruitmentOperations: false }, "c");
  assert.deepEqual(member.map((action) => action.label), ["New reimbursement request", "Go to my next assignment"]);
  const officer = commandActions({ canRecruitmentOperations: true }, "c");
  assert.equal(officer[0].label, "Schedule event");
  for (const action of officer) {
    assert.match(action.href, /^\/(admin|member)(\/|\?)/);
    assert.ok(action.href.includes("cycleId=c"), action.href);
  }
  // A member never gets a shortcut into an officer-only page.
  assert.ok(member.every((action) => action.href.startsWith("/member")));
});

test("actions list before pages and are found by name", () => {
  const actions = commandActions({ canRecruitmentOperations: true }, "c");
  const empty = filterCommands({ query: "", destinations: DESTINATIONS, actions, applicants: [], blind: false, applicantHref: TEMPLATE });
  assert.equal(empty[0].kind, "action");
  assert.ok(empty.slice(actions.length).every((item) => item.kind === "destination"));
  const found = filterCommands({ query: "schedule", destinations: DESTINATIONS, actions, applicants: [], blind: false, applicantHref: TEMPLATE });
  assert.deepEqual(found.map((item) => [item.kind, item.label]), [["action", "Schedule event"]]);
});
